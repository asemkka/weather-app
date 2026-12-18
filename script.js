'use strict';

/* =====================================================
   1. НАСТРОЙКИ
   ===================================================== */
const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search'; // поиск города → координаты
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast';     // погода по координатам
const REQUEST_TIMEOUT_MS = 10000; // таймаут запроса — 10 секунд
const HISTORY_LIMIT = 5;          // сколько городов хранить в истории
const FAVORITES_LIMIT = 8;        // максимум избранных городов
const DEFAULT_CITY = 'Бишкек';    // город при первом запуске

// Ключи для localStorage
const STORAGE_KEYS = {
  history: 'weatherApp.history',
  favorites: 'weatherApp.favorites',
  unit: 'weatherApp.unit',
  lastPlace: 'weatherApp.lastPlace',
};

// Коды погоды Open-Meteo (WMO) → текст и иконка
const WEATHER_CODES = {
  0: ['Ясно', '☀️'],
  1: ['Преимущественно ясно', '🌤️'],
  2: ['Переменная облачность', '⛅'],
  3: ['Пасмурно', '☁️'],
  45: ['Туман', '🌫️'],
  48: ['Изморозь, туман', '🌫️'],
  51: ['Слабая морось', '🌦️'],
  53: ['Морось', '🌦️'],
  55: ['Сильная морось', '🌦️'],
  56: ['Ледяная морось', '🌧️'],
  57: ['Сильная ледяная морось', '🌧️'],
  61: ['Небольшой дождь', '🌧️'],
  63: ['Дождь', '🌧️'],
  65: ['Сильный дождь', '🌧️'],
  66: ['Ледяной дождь', '🌧️'],
  67: ['Сильный ледяной дождь', '🌧️'],
  71: ['Небольшой снег', '🌨️'],
  73: ['Снег', '🌨️'],
  75: ['Сильный снег', '❄️'],
  77: ['Снежная крупа', '🌨️'],
  80: ['Небольшой ливень', '🌦️'],
  81: ['Ливень', '🌧️'],
  82: ['Сильный ливень', '⛈️'],
  85: ['Снегопад', '🌨️'],
  86: ['Сильный снегопад', '❄️'],
  95: ['Гроза', '⛈️'],
  96: ['Гроза с градом', '⛈️'],
  99: ['Сильная гроза с градом', '⛈️'],
};

/* =====================================================
   2. ЭЛЕМЕНТЫ СТРАНИЦЫ
   ===================================================== */
const els = {
  form: document.getElementById('search-form'),
  input: document.getElementById('city-input'),
  searchButton: document.getElementById('search-button'),
  status: document.getElementById('api-status'),
  favorites: document.getElementById('favorites'),
  history: document.getElementById('history'),
  message: document.getElementById('message'),
  loader: document.getElementById('loader'),
  weather: document.getElementById('weather'),
  city: document.getElementById('weather-city'),
  region: document.getElementById('weather-region'),
  favoriteButton: document.getElementById('favorite-button'),
  icon: document.getElementById('weather-icon'),
  temp: document.getElementById('weather-temp'),
  desc: document.getElementById('weather-desc'),
  feels: document.getElementById('weather-feels'),
  humidity: document.getElementById('weather-humidity'),
  wind: document.getElementById('weather-wind'),
  forecast: document.getElementById('forecast'),
  copyButton: document.getElementById('copy-button'),
  refreshButton: document.getElementById('refresh-button'),
  unitButton: document.getElementById('unit-button'),
  updatedAt: document.getElementById('updated-at'),
};

/* =====================================================
   3. СОСТОЯНИЕ ПРИЛОЖЕНИЯ
   ===================================================== */
const state = {
  place: null,     // текущий город { name, region, latitude, longitude }
  weather: null,   // последний ответ API с погодой
  unit: loadFromStorage(STORAGE_KEYS.unit, 'C') === 'F' ? 'F' : 'C',
  history: loadPlaceList(STORAGE_KEYS.history),
  favorites: loadPlaceList(STORAGE_KEYS.favorites),
  requestId: 0,    // номер последнего запроса — чтобы игнорировать устаревшие ответы
};

/* =====================================================
   4. LOCALSTORAGE (всё в try/catch: без хранилища приложение тоже работает)
   ===================================================== */
function loadFromStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch (error) {
    return fallback; // хранилище недоступно или данные испорчены
  }
}

function saveToStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    // Нет доступа к хранилищу (приватный режим, запрет) — просто не сохраняем
  }
}

// Загружаем список городов и отбрасываем некорректные записи
function loadPlaceList(key) {
  const list = loadFromStorage(key, []);
  return Array.isArray(list) ? list.filter(isValidPlace) : [];
}

function isValidPlace(place) {
  return Boolean(place)
    && typeof place.name === 'string'
    && Number.isFinite(place.latitude)
    && Number.isFinite(place.longitude);
}

/* =====================================================
   5. РАБОТА С API
   ===================================================== */

// Своя ошибка: type помогает выбрать понятное сообщение
class ApiError extends Error {
  constructor(type, detail = '') {
    super(type);
    this.name = 'ApiError';
    this.type = type;
    this.detail = detail;
  }
}

// Универсальный запрос: fetch + таймаут 10 секунд + разбор JSON
async function fetchJson(url) {
  if (!navigator.onLine) {
    throw new ApiError('offline');
  }

  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, { signal: controller.signal });

    if (response.status === 429) throw new ApiError('rate-limit');
    if (!response.ok) throw new ApiError('server', response.status);

    return await response.json();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error.name === 'AbortError') throw new ApiError('timeout');
    if (error instanceof SyntaxError) throw new ApiError('bad-data');
    // TypeError от fetch = сеть недоступна или сервер не ответил
    throw new ApiError(navigator.onLine ? 'network' : 'offline');
  } finally {
    clearTimeout(timerId);
  }
}

// Шаг 1: ищем город и получаем его координаты
async function loadPlace(cityName) {
  const params = new URLSearchParams({
    name: cityName,
    count: '1',
    language: 'ru',
    format: 'json',
  });
  const data = await fetchJson(`${GEO_URL}?${params}`);

  if (!data || !Array.isArray(data.results) || data.results.length === 0) {
    throw new ApiError('empty', cityName);
  }

  const found = data.results[0];
  return {
    name: found.name,
    region: [found.admin1, found.country].filter(Boolean).join(', '),
    latitude: found.latitude,
    longitude: found.longitude,
  };
}

// Шаг 2: получаем погоду по координатам
async function loadWeather(place) {
  const params = new URLSearchParams({
    latitude: place.latitude,
    longitude: place.longitude,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min',
    wind_speed_unit: 'ms',
    timezone: 'auto',
    forecast_days: '4',
  });
  const data = await fetchJson(`${WEATHER_URL}?${params}`);

  if (!data || !data.current || !data.daily || !Array.isArray(data.daily.time)) {
    throw new ApiError('bad-data');
  }
  return data;
}

// Главная функция: query — строка (название) или готовый объект города
async function loadAndShowWeather(query) {
  const requestId = ++state.requestId;
  showLoading(true);
  hideMessage();

  try {
    const place = typeof query === 'string' ? await loadPlace(query) : query;
    const weather = await loadWeather(place);

    if (requestId !== state.requestId) return; // пользователь уже запросил другой город

    state.place = place;
    state.weather = weather;
    saveToStorage(STORAGE_KEYS.lastPlace, place);
    addToHistory(place);
    showWeather();
    setApiStatus('ok');
  } catch (error) {
    if (requestId !== state.requestId) return;
    handleError(error);
  } finally {
    if (requestId === state.requestId) showLoading(false);
  }
}

/* =====================================================
   6. ОТОБРАЖЕНИЕ
   ===================================================== */

// Перевод температуры (API отдаёт °C, °F считаем сами — без лишнего запроса)
function formatTemp(celsius) {
  const value = state.unit === 'F' ? celsius * 9 / 5 + 32 : celsius;
  return `${Math.round(value)}°${state.unit}`;
}

function getWeatherInfo(code, isDay = 1) {
  const [text, icon] = WEATHER_CODES[code] || ['Нет данных', '🌡️'];
  // Ночью вместо солнца показываем луну
  const nightIcon = { '☀️': '🌙', '🌤️': '☁️' }[icon];
  return { text, icon: !isDay && nightIcon ? nightIcon : icon };
}

// Название дня недели из строки 'YYYY-MM-DD'
function formatDayName(dateString, index) {
  if (index === 0) return 'Сегодня';
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('ru-RU', { weekday: 'short' });
}

function showWeather() {
  const { place, weather } = state;
  const current = weather.current;
  const info = getWeatherInfo(current.weather_code, current.is_day);

  els.city.textContent = place.name;
  els.region.textContent = place.region || '';
  els.icon.textContent = info.icon;
  els.temp.textContent = formatTemp(current.temperature_2m);
  els.desc.textContent = info.text;
  els.feels.textContent = formatTemp(current.apparent_temperature);
  els.humidity.textContent = `${Math.round(current.relative_humidity_2m)}%`;
  els.wind.textContent = `${Math.round(current.wind_speed_10m)} м/с`;
  els.updatedAt.textContent = `Обновлено: ${current.time.slice(11, 16)} по местному времени города`;

  showForecast(weather.daily);
  showFavoriteButton();
  els.weather.hidden = false;
}

function showForecast(daily) {
  els.forecast.replaceChildren(); // очищаем старый прогноз

  daily.time.forEach((date, i) => {
    const info = getWeatherInfo(daily.weather_code[i]);
    const item = document.createElement('li');
    item.className = 'forecast__day';
    item.innerHTML = `
      <div class="forecast__name"></div>
      <div class="forecast__icon" aria-hidden="true"></div>
      <div class="forecast__max"></div>
      <div class="forecast__min"></div>`;
    // textContent — безопасно, данные из API не выполняются как HTML
    item.querySelector('.forecast__name').textContent = formatDayName(date, i);
    item.querySelector('.forecast__icon').textContent = info.icon;
    item.querySelector('.forecast__max').textContent = formatTemp(daily.temperature_2m_max[i]);
    item.querySelector('.forecast__min').textContent = formatTemp(daily.temperature_2m_min[i]);
    item.title = info.text;
    els.forecast.append(item);
  });
}

function showLoading(isLoading) {
  els.loader.hidden = !isLoading;
  els.weather.classList.toggle('is-loading', isLoading);
  els.searchButton.disabled = isLoading;
  els.refreshButton.disabled = isLoading;
}

function showMessage(text) {
  els.message.textContent = text;
  els.message.hidden = false;
}

function hideMessage() {
  els.message.hidden = true;
}

// Статус API: 'ok' | 'bad' | 'checking'
function setApiStatus(status) {
  const texts = { ok: 'API connected', bad: 'API unavailable', checking: 'Checking API…' };
  els.status.className = `status status--${status}`;
  els.status.querySelector('.status__text').textContent = texts[status];
}

function showUnitButton() {
  els.unitButton.textContent = state.unit === 'C' ? '°C → °F' : '°F → °C';
}

/* =====================================================
   7. ОШИБКИ
   ===================================================== */
function getErrorMessage(error) {
  switch (error.type) {
    case 'offline': return 'Нет подключения к интернету. Проверьте сеть и попробуйте снова.';
    case 'timeout': return 'API не отвечает больше 10 секунд. Попробуйте позже.';
    case 'network': return 'Не удалось связаться с API: сервер недоступен.';
    case 'rate-limit': return 'Слишком много запросов. Подождите минуту и попробуйте снова.';
    case 'server': return `Сервер погоды вернул ошибку (код ${error.detail}). Попробуйте позже.`;
    case 'empty': return `Город «${error.detail}» не найден. Проверьте название.`;
    case 'bad-data': return 'API вернул неожиданные данные. Попробуйте ещё раз.';
    default: return 'Что-то пошло не так. Попробуйте ещё раз.';
  }
}

function handleError(error) {
  console.warn('Ошибка запроса:', error.type || error);
  showMessage(getErrorMessage(error));
  // «Город не найден» значит, что API ответил — значит, он доступен
  setApiStatus(error.type === 'empty' ? 'ok' : 'bad');
}

/* =====================================================
   8. ДОП. ФУНКЦИЯ 1 — ИСТОРИЯ ЗАПРОСОВ
   ===================================================== */
function getPlaceKey(place) {
  return `${place.latitude.toFixed(2)},${place.longitude.toFixed(2)}`;
}

function addToHistory(place) {
  const key = getPlaceKey(place);
  // Убираем дубликат и ставим город в начало списка
  state.history = [place, ...state.history.filter(p => getPlaceKey(p) !== key)]
    .slice(0, HISTORY_LIMIT);
  saveToStorage(STORAGE_KEYS.history, state.history);
  renderHistory();
}

function handleClearHistory() {
  state.history = [];
  saveToStorage(STORAGE_KEYS.history, []);
  renderHistory();
}

/* =====================================================
   9. ДОП. ФУНКЦИЯ 2 — ИЗБРАННОЕ
   ===================================================== */
function isFavorite(place) {
  const key = getPlaceKey(place);
  return state.favorites.some(p => getPlaceKey(p) === key);
}

function handleFavoriteToggle() {
  if (!state.place) return;
  const key = getPlaceKey(state.place);

  if (isFavorite(state.place)) {
    state.favorites = state.favorites.filter(p => getPlaceKey(p) !== key);
  } else if (state.favorites.length >= FAVORITES_LIMIT) {
    showMessage(`В избранном может быть не больше ${FAVORITES_LIMIT} городов.`);
    return;
  } else {
    state.favorites = [...state.favorites, state.place];
  }

  saveToStorage(STORAGE_KEYS.favorites, state.favorites);
  showFavoriteButton();
  renderFavorites();
}

function showFavoriteButton() {
  const active = isFavorite(state.place);
  els.favoriteButton.textContent = active ? '★' : '☆';
  els.favoriteButton.setAttribute('aria-pressed', String(active));
  els.favoriteButton.title = active ? 'Убрать из избранного' : 'Добавить в избранное';
}

// Общая отрисовка ряда «чипов» (для истории и избранного)
function renderChips(container, label, places, extraButton) {
  container.replaceChildren();
  container.hidden = places.length === 0;
  if (places.length === 0) return;

  const caption = document.createElement('span');
  caption.className = 'chips__label';
  caption.textContent = label;
  container.append(caption);

  places.forEach(place => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = place.name;
    chip.title = place.region || place.name;
    chip.addEventListener('click', () => loadAndShowWeather(place));
    container.append(chip);
  });

  if (extraButton) container.append(extraButton);
}

function renderHistory() {
  const clearButton = document.createElement('button');
  clearButton.type = 'button';
  clearButton.className = 'chip chip--clear';
  clearButton.textContent = 'Очистить';
  clearButton.addEventListener('click', handleClearHistory);
  renderChips(els.history, 'Недавние:', state.history, clearButton);
}

function renderFavorites() {
  renderChips(els.favorites, '★ Избранное:', state.favorites);
}

/* =====================================================
   10. ДОП. ФУНКЦИЯ 3 — КОПИРОВАНИЕ ПОГОДЫ
   ===================================================== */
function buildWeatherText() {
  const { place, weather } = state;
  const c = weather.current;
  const where = place.region ? `${place.name} (${place.region})` : place.name;
  return `Погода: ${where} — ${formatTemp(c.temperature_2m)}, ${getWeatherInfo(c.weather_code).text.toLowerCase()}. `
    + `Ощущается как ${formatTemp(c.apparent_temperature)}, влажность ${Math.round(c.relative_humidity_2m)}%, `
    + `ветер ${Math.round(c.wind_speed_10m)} м/с.`;
}

async function handleCopy() {
  if (!state.weather) return;
  const text = buildWeatherText();

  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    // Запасной способ, если Clipboard API недоступен (например, файл открыт без https)
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }

  els.copyButton.textContent = 'Скопировано ✓';
  setTimeout(() => { els.copyButton.textContent = 'Копировать'; }, 1500);
}

/* =====================================================
   11. ОБРАБОТЧИКИ СОБЫТИЙ
   ===================================================== */
function handleSearch(event) {
  event.preventDefault();
  const cityName = els.input.value.trim();

  if (cityName.length < 2) {
    showMessage('Введите название города (минимум 2 буквы).');
    els.input.focus();
    return;
  }
  loadAndShowWeather(cityName);
}

function handleRefresh() {
  if (state.place) loadAndShowWeather(state.place);
}

function handleUnitToggle() {
  state.unit = state.unit === 'C' ? 'F' : 'C';
  saveToStorage(STORAGE_KEYS.unit, state.unit);
  showUnitButton();
  if (state.weather) showWeather(); // пересчитываем без нового запроса
}

function handleOffline() {
  setApiStatus('bad');
  showMessage(getErrorMessage({ type: 'offline' }));
}

function handleOnline() {
  hideMessage();
  setApiStatus('checking');
  loadAndShowWeather(state.place || DEFAULT_CITY);
}

/* =====================================================
   12. ЗАПУСК
   ===================================================== */
function init() {
  els.form.addEventListener('submit', handleSearch);
  els.favoriteButton.addEventListener('click', handleFavoriteToggle);
  els.copyButton.addEventListener('click', handleCopy);
  els.refreshButton.addEventListener('click', handleRefresh);
  els.unitButton.addEventListener('click', handleUnitToggle);
  window.addEventListener('offline', handleOffline);
  window.addEventListener('online', handleOnline);

  showUnitButton();
  renderFavorites();
  renderHistory();

  // Открываем последний город или город по умолчанию — это же проверка связи с API
  const lastPlace = loadFromStorage(STORAGE_KEYS.lastPlace, null);
  loadAndShowWeather(isValidPlace(lastPlace) ? lastPlace : DEFAULT_CITY);
}

init();
