// Изолированный обработчик знает только публичную сводку. Все файлы,
// ключи, подтверждения и операции остаются в доверенной службе владельца.
/**
 * Небольшие модели показываем в байтах или килобайтах. У пустого архива
 * должен отображаться ноль, у пока недоступного размера — прочерк.
 */
function size(n) {
  if (n == null) {
    return '—';
  }

  if (n < 1024) {
    return n + ' Б';
  }

  return n < 1048576 ? (n / 1024).toFixed(1) + ' КБ' : (n / 1048576).toFixed(1) + ' МБ';
}

const join = (...items) => items.filter((v) => v !== null && v !== undefined && v !== '').join(' · ');
const STATUS = {
  submitting: 'Отправка',
  waiting: 'Ожидание',
  queued: 'В очереди',
  running: 'В работе',
  downloading: 'Загрузка',
  ready: 'Готово',
  failed: 'Ошибка',
  unknown: 'Исход неизвестен',
  unresolved: 'Ожидание завершено вручную',
  remote: 'У исполнителя',
  lightened: 'Файл выгружен',
};
const PAYMENT = {
  unpaid: 'Нет списаний',
  reserved: 'Зарезервировано',
  refunded: 'Возврат',
  unknown: 'Списание неизвестно',
  free: 'Бесплатно',
};

/**
 * Показываем единицы самого исполнителя. Неизвестную стоимость
 * нельзя подменять нулём в момент ожидания окончательного расчёта.
 */
function cost(item) {
  const value = item.actual ?? item.estimated;
  const amount = value == null ? '' : String(value) + (item.unit ? ' ' + item.unit : '');

  if (item.payment === 'free' || item.payment === 'unpaid') {
    return PAYMENT[item.payment];
  }

  const title = PAYMENT[item.payment] ?? (item.actual != null ? 'Списано' : amount ? 'Оценка' : '');

  return [title, amount].filter(Boolean).join(' ');
}

const STATES = {
  running: 'В работе',
  ready: 'Готово',
  cancelled: 'Вызов отменён',
  failed: 'Ответ получен, версия не создана',
  unknown: 'Исход неизвестен, проверьте расходы',
};

/**
 * Общий предел строк совпадает с контрактом клиента, включая названия
 * и произвольные метки из импортированных файлов библиотеки.
 */
function row(id, title, detail, children) {
  return {
    id,
    label: String(title || '—').slice(0, 200),
    ...(detail ? { detail: detail.slice(0, 790) } : {}),
    ...(children?.length ? { children } : {}),
  };
}

/**
 * У карточки модели виден её точный идентификатор. При отказе разбора сетки
 * остаются метаданные, связи версий, статистика и доступные файлы.
 */
function library(data) {
  if (data.model) {
    const m = data.model;
    const rows = [row('model', m.name, join(
      m.project, size(m.bytes), m.tags.join(', '), m.id,
      data.hasMesh ? '' : 'Предпросмотр недоступен. Поддержаны встроенные треугольники GLB до 64 МиБ.',
    ))];

    for (const [i, version] of data.versions.entries()) {
      const current = version.id === data.selected;
      const title = join(version.id === m.main ? 'Основная' : current ? 'Открыта' : '', version.label);
      const status = STATUS[version.status] ?? version.status;
      const progress = version.status === 'ready' ? '' : version.progress + '%';

      rows.push(row('v-' + i, title, join(
        version.id, status, progress, cost(version), version.parent && 'От ' + version.parent,
        version.triangles != null ? 'Треугольников ' + version.triangles : '',
        version.files.join(', '),
      )));
    }

    return rows;
  }

  return [
    row('page', 'Моделей — ' + data.total, join('Страница ' + data.page + ' из ' + data.pages,
      data.total ? 'Выберите «Модель и версия»' : 'Выберите «Импорт файла» или «Создать»',
      data.broken ? 'Повреждено ' + data.broken : '')),
    ...data.models.map((m, i) => row('m-' + i, m.name, join(
      m.project, size(m.bytes), m.versions + ' верс.', m.active ? 'Активно ' + m.active : '',
      m.tags.join(', '), m.spent ? 'Расход ' + m.spent : '', m.id,
    ))),
  ];
}

/**
 * Неизвестный платёж показывается в том состоянии, которое вернул журнал.
 * Сбой получения истории помечается отдельно от активных заданий.
 */
function jobs(data) {
  const result = [];
  const append = (key, title, rows) => {
    const children = rows.map((r, i) => {
      const progress = Number.isFinite(r.progress) ? r.progress + '%' : '';

      return row(key + '-' + i, join(r.label, STATUS[r.status] ?? r.status, progress),
        join(r.model, r.intent, r.child, r.task, r.updated, cost(r)));
    });

    result.push(row(key, title + ' · ' + rows.length, '', children));
  };

  if (data.children) {
    result.push(row('order', data.intent, data.modelId));
    append('children', 'Задания заказа', data.children);

    return result;
  }

  if (data.personal?.length) {
    const rows = data.personal.map((job, i) => row('text-' + i, join(job.target, STATES[job.status]),
      join(job.model, job.version, job.updated.slice(0, 16), job.id,
        job.actual != null ? 'Стоимость ' + job.actual : 'Стоимость неизвестна')));

    result.push(row('text', 'Текстовые исполнители · ' + rows.length, '', rows));
  }

  if (data.single) {
    return result;
  }

  if (data.journalError) {
    result.push(row('journal', 'Журнал текстовых исполнителей недоступен'));
  }

  append('active', 'В работе', data.active);
  append('recent', 'Завершённые за сутки', data.recent);
  result.push(row('external', 'Внешние заказы · ' + data.external.length,
    data.partial ? 'История получена не полностью' : '', data.external.map((r, i) =>
      row('ext-' + i, r.label, join(r.provider, r.task, r.credits)))));
  result.push(row('week', 'За неделю', '', data.groups.map((g, i) =>
    row('group-' + i, g.provider || 'Расходы',
      join('В 3D ' + g.spent, 'Прочие ' + g.external, 'Резерв ' + g.reserved)))));

  return result;
}

/**
 * Успех команды сообщается отдельной квитанцией сервера. Здесь только
 * представление результата и доступных в настоящий момент данных.
 */
export default function handle({ viewId, data }) {
  if (!data || data.message || !Object.keys(data).length) {
    return { rows: [row('status', data?.message || 'Обновите данные')] };
  }

  if (viewId === 'library' && !data.intent) {
    return { rows: library(data) };
  }

  if (viewId === 'jobs') {
    return { rows: jobs(data) };
  }

  if (data.intent) {
    return { rows: [row('intent', data.operation, join(data.intent, data.price))] };
  }

  const rows = [row('disk', data.ok ? 'Библиотека подключена' : 'Библиотека недоступна',
    join(size(data.bytes), 'Свободно ' + size(data.free), data.low ? 'Мало места' : '',
      'Активно ' + data.active, data.autoImport ? 'Автоимпорт включён' : 'Автоимпорт выключен'))];

  if (viewId === 'create') {
    rows.push(row('flow', 'Генерация 3D', data.canGenerate
      ? 'Выберите профиль. Перед оплатой проверьте цену и параметры.'
      : 'Нет доступных профилей. Проверьте Tripo в настройках исполнителей.'));
    rows.push(row('compose', 'Создать по тексту', data.modelText
      ? join(data.executor || 'Укажите исполнителя и ID модели', 'Результат сохранится в библиотеке как GLB')
      : 'Хост не поддерживает вызов текстовой модели.'));
  }

  for (const [i, provider] of data.providers.entries()) {
    const balance = provider.balance;
    const note = balance ? join('Доступно ' + balance.available, 'Резерв ' + balance.reserved) : '';

    rows.push(row('p-' + i, provider.name,
      join(provider.id, provider.available ? 'Доступен' : 'Недоступен', note)));
  }

  return { rows };
}
