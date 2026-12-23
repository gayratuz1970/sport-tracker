(() => {
  'use strict';

  const STORAGE_KEY = 'zozh_tracker_data_v1';
  const THEME_KEY = 'zozh_tracker_theme_v1';
  const USE_API = window.location.protocol !== 'file:';
  let currentUser = null;

  function getStorageKey() {
    return currentUser ? `${STORAGE_KEY}_u${currentUser.id}` : STORAGE_KEY;
  }

  async function apiRequest(method, url, body) {
    if (!USE_API) return null;
    try {
      const options = {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin'
      };
      if (body !== undefined) {
        options.body = JSON.stringify(body);
      }
      const res = await fetch(url, options);
      if (res.status === 401 && getCurrentPage() !== 'auth') {
        window.location.replace('auth.html');
        return null;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async function syncFromServer() {
    const remote = await apiRequest('GET', '/api/state');
    if (remote && remote.profile) {
      state = normalizeState(remote);
      saveState();
      renderAll();
    }
  }

  const ACTIVITY_MULTIPLIERS = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    active: 1.725
  };

  const MEAL_TYPE_LABELS = {
    breakfast: 'Завтрак',
    snack: 'Перекус',
    lunch: 'Обед',
    afternoon: 'Полдник',
    dinner: 'Ужин'
  };

  const WORKOUT_TYPE_LABELS = {
    strength: 'Силовая',
    cardio: 'Кардио',
    hiit: 'HIIT',
    stretch: 'Растяжка',
    other: 'Другое'
  };

  const INTENSITY_LABELS = {
    light: 'Лёгкая',
    medium: 'Средняя',
    high: 'Высокая'
  };

  const DEFAULT_HABITS = [
    { id: 'h1', time: '06:00', title: 'Подъём в 6:00' },
    { id: 'h2', time: '06:05', title: 'Стакан воды сразу после пробуждения' },
    { id: 'h3', time: '06:15', title: 'Зарядка 10 минут' },
    { id: 'h4', time: '07:30', title: 'Завтрак до 8:00' },
    { id: 'h5', time: '13:00', title: 'Обед в 13:00' },
    { id: 'h6', time: '18:30', title: 'Ужин до 19:00' },
    { id: 'h7', time: '19:30', title: 'Прогулка 30 минут' },
    { id: 'h8', time: '22:45', title: 'Отбой до 23:00' }
  ];

  const QUOTES = [
    'Маленькие шаги каждый день приводят к большим результатам.',
    'Дисциплина — это выбор между тем, чего хочется сейчас, и тем, чего хочется больше всего.',
    'Забота о теле — это инвестиция, которая всегда окупается.',
    'Не нужно быть идеальным, достаточно быть последовательным.',
    'Движение — это жизнь, а сон и вода — её лучшее топливо.',
    'Каждая тренировка и каждый полезный приём пищи приближают вас к цели.',
    'Прогресс измеряется не скоростью, а постоянством.'
  ];

  const HEALTHY_FOODS = [
    {
      category: 'Белки',
      items: [
        { name: 'Куриная грудка', calories: 113, protein: 23.6, fat: 1.9, carbs: 0.4 },
        { name: 'Индейка', calories: 115, protein: 21.6, fat: 2.0, carbs: 0.5 },
        { name: 'Лосось', calories: 208, protein: 20.4, fat: 13.4, carbs: 0 },
        { name: 'Треска', calories: 82, protein: 17.8, fat: 0.7, carbs: 0 },
        { name: 'Яйца', calories: 155, protein: 12.6, fat: 10.6, carbs: 1.1 },
        { name: 'Творог 2–5%', calories: 121, protein: 17.2, fat: 5.0, carbs: 1.8 },
        { name: 'Греческий йогурт', calories: 66, protein: 10.0, fat: 2.0, carbs: 3.6 }
      ]
    },
    {
      category: 'Сложные углеводы',
      items: [
        { name: 'Овсянка', calories: 88, protein: 3.0, fat: 1.7, carbs: 15.0 },
        { name: 'Гречка (варёная)', calories: 110, protein: 4.2, fat: 1.1, carbs: 21.3 },
        { name: 'Киноа (варёная)', calories: 120, protein: 4.4, fat: 1.9, carbs: 21.3 },
        { name: 'Бурый рис (варёный)', calories: 111, protein: 2.6, fat: 0.9, carbs: 23.0 },
        { name: 'Цельнозерновой хлеб', calories: 247, protein: 13.0, fat: 3.4, carbs: 41.0 },
        { name: 'Батат', calories: 86, protein: 1.6, fat: 0.1, carbs: 20.1 }
      ]
    },
    {
      category: 'Клетчатка',
      items: [
        { name: 'Брокколи', calories: 34, protein: 2.8, fat: 0.4, carbs: 6.6 },
        { name: 'Шпинат', calories: 23, protein: 2.9, fat: 0.4, carbs: 3.6 },
        { name: 'Огурцы', calories: 15, protein: 0.8, fat: 0.1, carbs: 2.8 },
        { name: 'Помидоры', calories: 18, protein: 0.9, fat: 0.2, carbs: 3.9 },
        { name: 'Болгарский перец', calories: 27, protein: 1.3, fat: 0.3, carbs: 5.3 },
        { name: 'Яблоки', calories: 52, protein: 0.3, fat: 0.2, carbs: 13.8 },
        { name: 'Ягоды', calories: 45, protein: 1.0, fat: 0.3, carbs: 10.0 }
      ]
    },
    {
      category: 'Полезные жиры',
      items: [
        { name: 'Авокадо', calories: 160, protein: 2.0, fat: 14.7, carbs: 8.5 },
        { name: 'Оливковое масло', calories: 884, protein: 0, fat: 100, carbs: 0 },
        { name: 'Миндаль', calories: 579, protein: 21.2, fat: 49.9, carbs: 21.6 },
        { name: 'Грецкие орехи', calories: 654, protein: 15.2, fat: 65.2, carbs: 13.7 },
        { name: 'Семена льна', calories: 534, protein: 18.3, fat: 42.2, carbs: 28.9 }
      ]
    },
    {
      category: 'Напитки',
      items: [
        { name: 'Вода', calories: 0, protein: 0, fat: 0, carbs: 0 },
        { name: 'Зелёный чай', calories: 1, protein: 0, fat: 0, carbs: 0.2 },
        { name: 'Травяной чай', calories: 2, protein: 0, fat: 0, carbs: 0.4 }
      ]
    }
  ];

  const RESTRICTED_FOODS = [
    'Сахар',
    'Белая мука',
    'Фастфуд',
    'Сладкие газировки',
    'Алкоголь',
    'Колбасы',
    'Майонез'
  ];

  const WEEKLY_WORKOUT_PLAN = [
    { dayIndex: 1, day: 'Пн', type: 'Силовая (фулбоди)', duration: '45 мин', intensity: 'Средняя' },
    { dayIndex: 2, day: 'Вт', type: 'Кардио (бег/велосипед)', duration: '30–40 мин', intensity: '60–70% ЧСС' },
    { dayIndex: 3, day: 'Ср', type: 'Отдых / растяжка', duration: '20 мин', intensity: 'Лёгкая' },
    { dayIndex: 4, day: 'Чт', type: 'HIIT (интервальная)', duration: '25 мин', intensity: 'Высокая' },
    { dayIndex: 5, day: 'Пт', type: 'Силовая (фулбоди)', duration: '45 мин', intensity: 'Средняя' },
    { dayIndex: 6, day: 'Сб', type: 'Активный отдых (ходьба, плавание)', duration: '60 мин', intensity: 'Лёгкая' },
    { dayIndex: 0, day: 'Вс', type: 'Полный отдых', duration: '—', intensity: '—' }
  ];

  function createDefaultState() {
    return {
      profile: {
        gender: 'male',
        age: 30,
        height: 180,
        weight: 85,
        targetWeight: 75,
        activity: 'moderate'
      },
      habitItems: DEFAULT_HABITS.map(item => ({ ...item })),
      habits: {},
      meals: {},
      water: {},
      workouts: {},
      sleep: {},
      weightLog: [],
      measurements: []
    };
  }

  let state = loadState();
  let activeTab = 'dashboard';
  let selectedSleepQuality = 4;
  let timerTotalSeconds = 60;
  let timerRemainingSeconds = 60;
  let timerInterval = null;
  let currentQuoteIndex = Math.floor(Math.random() * QUOTES.length);

  // ---------- Helpers ----------

  function getTodayKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getCurrentTimeInput() {
    const now = new Date();
    const h = String(now.getHours()).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }

  function formatDisplayDate(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3000);
  }

  function loadState() {
    const fallback = createDefaultState();
    try {
      const raw = localStorage.getItem(getStorageKey());
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return normalizeState(parsed);
    } catch {
      return fallback;
    }
  }

  function normalizeState(raw) {
    const base = createDefaultState();
    if (!raw || typeof raw !== 'object') return base;

    if (raw.profile && typeof raw.profile === 'object') {
      base.profile = {
        gender: raw.profile.gender === 'female' ? 'female' : 'male',
        age: clampNumber(raw.profile.age, 14, 110, 30),
        height: clampNumber(raw.profile.height, 100, 250, 180),
        weight: clampNumber(raw.profile.weight, 25, 350, 85),
        targetWeight: clampNumber(raw.profile.targetWeight, 25, 350, 75),
        activity: ACTIVITY_MULTIPLIERS[raw.profile.activity] ? raw.profile.activity : 'moderate'
      };
    }

    if (Array.isArray(raw.habitItems) && raw.habitItems.length > 0) {
      base.habitItems = raw.habitItems.map((item, idx) => ({
        id: String(item.id || `h_${idx}`),
        time: typeof item.time === 'string' && /^\d{2}:\d{2}$/.test(item.time) ? item.time : '08:00',
        title: String(item.title || 'Привычка')
      }));
    }

    if (raw.habits && typeof raw.habits === 'object') {
      base.habits = raw.habits;
    }
    if (raw.meals && typeof raw.meals === 'object') {
      base.meals = raw.meals;
    }
    if (raw.water && typeof raw.water === 'object') {
      base.water = raw.water;
    }
    if (raw.workouts && typeof raw.workouts === 'object') {
      base.workouts = raw.workouts;
    }
    if (raw.sleep && typeof raw.sleep === 'object') {
      base.sleep = raw.sleep;
    }
    if (Array.isArray(raw.weightLog)) {
      base.weightLog = raw.weightLog
        .filter(item => item && typeof item.date === 'string' && Number.isFinite(Number(item.weight)))
        .map(item => ({ date: item.date, weight: Number(item.weight) }))
        .sort((a, b) => a.date.localeCompare(b.date));
    }
    if (Array.isArray(raw.measurements)) {
      base.measurements = raw.measurements;
    }

    return base;
  }

  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < min || n > max) return fallback;
    return n;
  }

  function saveState() {
    try {
      localStorage.setItem(getStorageKey(), JSON.stringify(state));
    } catch {
      showToast('Не удалось сохранить данные в localStorage', 'error');
    }
  }

  // ---------- Formulas ----------

  function calculateNutritionMetrics() {
    const p = state.profile;
    const latestWeight = getLatestWeight();
    const weight = latestWeight || p.weight;
    const base = 10 * weight + 6.25 * p.height - 5 * p.age;
    const bmr = Math.round(p.gender === 'male' ? base + 5 : base - 161);
    const multiplier = ACTIVITY_MULTIPLIERS[p.activity] || 1.55;
    const tdee = Math.round(bmr * multiplier);
    const deficit = Math.max(bmr, Math.round(tdee * 0.8));
    const waterNorm = Math.max(1500, Math.round((weight * 30) / 50) * 50);
    return { bmr, tdee, deficit, waterNorm };
  }

  function getLatestWeight() {
    if (state.weightLog.length > 0) {
      const sorted = [...state.weightLog].sort((a, b) => a.date.localeCompare(b.date));
      return sorted[sorted.length - 1].weight;
    }
    return state.profile.weight;
  }

  function calculateBMI(weight, heightCm) {
    if (!weight || !heightCm) return null;
    const heightM = heightCm / 100;
    return weight / (heightM * heightM);
  }

  function getBMICategory(bmi) {
    if (bmi < 18.5) return 'Недостаточный вес';
    if (bmi < 25) return 'Норма';
    if (bmi < 30) return 'Избыточный вес';
    return 'Ожирение';
  }

  function calculateSleepDurationMinutes(bedtime, wakeUp) {
    if (!bedtime || !wakeUp) return 0;
    const [bh, bm] = bedtime.split(':').map(Number);
    const [wh, wm] = wakeUp.split(':').map(Number);
    const start = bh * 60 + bm;
    let end = wh * 60 + wm;
    if (end <= start) end += 24 * 60;
    return end - start;
  }

  function formatMinutes(totalMin) {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return `${h} ч ${m} мин`;
  }

  function getWorkoutsList() {
    const result = [];
    for (const [date, entry] of Object.entries(state.workouts)) {
      if (Array.isArray(entry)) {
        entry.forEach((w, idx) => result.push({ date, idx, ...w }));
      } else if (entry && typeof entry === 'object') {
        result.push({ date, idx: -1, ...entry });
      }
    }
    return result.sort((a, b) => b.date.localeCompare(a.date));
  }

  function getDaysWithoutWorkout() {
    const workouts = getWorkoutsList();
    if (workouts.length === 0) return null;
    const latestDateStr = workouts[0].date;
    const [y, m, d] = latestDateStr.split('-').map(Number);
    const latest = new Date(y, m - 1, d);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffMs = today.getTime() - latest.getTime();
    return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
  }

  function getCurrentPage() {
    return (document.body && document.body.dataset && document.body.dataset.page) || 'dashboard';
  }

  // ---------- Render Functions ----------

  function renderAll() {
    renderHeaderDates();
    renderSleepReminder();
    const page = getCurrentPage();
    if (page === 'dashboard') renderDashboard();
    else if (page === 'routine') renderRoutine();
    else if (page === 'nutrition') renderNutrition();
    else if (page === 'workouts') renderWorkouts();
    else if (page === 'sleep') renderSleep();
    else if (page === 'progress') renderProgress();
    else if (page === 'settings') renderSettings();
  }

  function renderHeaderDates() {
    const todayKey = getTodayKey();
    const formatted = formatDisplayDate(todayKey);
    const sidebarDate = document.getElementById('sidebar-date');
    const dashDate = document.getElementById('dashboard-date-label');
    if (sidebarDate) sidebarDate.textContent = formatted;
    if (dashDate) dashDate.textContent = `Сегодня, ${formatted}`;
  }

  function renderSleepReminder() {
    const banner = document.getElementById('sleep-reminder-banner');
    if (!banner) return;
    const hour = new Date().getHours();
    const todaySleep = state.sleep[getTodayKey()];
    const shouldShow = hour >= 23 && !todaySleep;
    banner.classList.toggle('hidden', !shouldShow);
  }

  function renderDashboard() {
    const today = getTodayKey();
    const { deficit, waterNorm } = calculateNutritionMetrics();

    // Quote
    const quoteEl = document.getElementById('daily-quote');
    if (quoteEl) quoteEl.textContent = QUOTES[currentQuoteIndex];

    // Calories
    const todayMeals = state.meals[today] || [];
    const eaten = todayMeals.reduce((sum, m) => sum + (Number(m.calories) || 0), 0);
    const calPct = Math.min(100, Math.round((eaten / deficit) * 100));
    const calBar = document.getElementById('dash-calories-bar');
    document.getElementById('dash-calories-text').textContent = `${eaten} / ${deficit} ккал`;
    calBar.style.width = `${calPct}%`;
    calBar.className = `progress-fill ${eaten > deficit ? 'danger' : 'green'}`;
    const remaining = deficit - eaten;
    document.getElementById('dash-calories-hint').textContent =
      remaining >= 0 ? `Осталось: ${remaining} ккал` : `Превышение на ${Math.abs(remaining)} ккал`;

    // Water
    const water = Number(state.water[today]) || 0;
    const waterPct = Math.min(100, Math.round((water / waterNorm) * 100));
    document.getElementById('dash-water-text').textContent = `${water} / ${waterNorm} мл`;
    document.getElementById('dash-water-bar').style.width = `${waterPct}%`;
    document.getElementById('dash-water-hint').textContent =
      water >= waterNorm ? 'Дневная норма воды выполнена!' : `Осталось ${waterNorm - water} мл`;

    // Workout
    const todayWorkouts = getWorkoutsList().filter(w => w.date === today);
    const hasWorkout = todayWorkouts.length > 0;
    const workoutBadge = document.getElementById('dash-workout-status');
    workoutBadge.textContent = hasWorkout ? 'Да' : 'Нет';
    workoutBadge.classList.toggle('done', hasWorkout);
    document.getElementById('dash-workout-bar').style.width = hasWorkout ? '100%' : '0%';
    document.getElementById('dash-workout-hint').textContent = hasWorkout
      ? `${WORKOUT_TYPE_LABELS[todayWorkouts[0].type] || 'Тренировка'} (${todayWorkouts[0].duration} мин)`
      : 'Сегодня ещё не отмечена';

    // Sleep
    const todaySleep = state.sleep[today];
    if (todaySleep) {
      const mins = calculateSleepDurationMinutes(todaySleep.bedtime, todaySleep.wakeUp);
      const hours = (mins / 60).toFixed(1);
      const sleepPct = Math.min(100, Math.round((mins / (8 * 60)) * 100));
      document.getElementById('dash-sleep-text').textContent = `${hours} ч`;
      document.getElementById('dash-sleep-bar').style.width = `${sleepPct}%`;
      document.getElementById('dash-sleep-hint').textContent = `Качество: ${'★'.repeat(todaySleep.quality || 4)}`;
    } else {
      document.getElementById('dash-sleep-text').textContent = '— ч';
      document.getElementById('dash-sleep-bar').style.width = '0%';
      document.getElementById('dash-sleep-hint').textContent = 'Норма: 7–9 часов';
    }

    // Weight
    const currentWeight = getLatestWeight();
    const targetWeight = state.profile.targetWeight;
    const startWeight = state.weightLog.length > 0 ? state.weightLog[0].weight : state.profile.weight;
    document.getElementById('dash-weight-text').textContent = `${currentWeight} кг`;
    let goalPct = 0;
    if (startWeight > targetWeight) {
      goalPct = Math.max(0, Math.min(100, Math.round(((startWeight - currentWeight) / (startWeight - targetWeight)) * 100)));
    } else if (currentWeight <= targetWeight) {
      goalPct = 100;
    }
    document.getElementById('dash-weight-bar').style.width = `${goalPct}%`;
    document.getElementById('dash-weight-hint').textContent = `Цель: ${targetWeight} кг (${goalPct}%)`;

    // Habits
    const todayHabits = getTodayHabitsArray();
    const doneCount = todayHabits.filter(Boolean).length;
    const totalHabits = state.habitItems.length;
    const habitsPct = totalHabits > 0 ? Math.round((doneCount / totalHabits) * 100) : 0;
    document.getElementById('dash-habits-text').textContent = `${doneCount} / ${totalHabits}`;
    document.getElementById('dash-habits-bar').style.width = `${habitsPct}%`;
    document.getElementById('dash-habits-hint').textContent = `Выполнено ${habitsPct}% привычек`;
  }

  // ---------- Routine ----------

  function getTodayHabitsArray() {
    const today = getTodayKey();
    const existing = state.habits[today];
    if (!Array.isArray(existing)) {
      return state.habitItems.map(() => false);
    }
    return state.habitItems.map((_, idx) => Boolean(existing[idx]));
  }

  function renderRoutine() {
    const today = getTodayKey();
    const checked = getTodayHabitsArray();
    const listEl = document.getElementById('habit-list');
    listEl.innerHTML = '';

    if (state.habitItems.length === 0) {
      listEl.innerHTML = '<li class="empty-state">Список привычек пуст. Добавьте первую привычку ниже.</li>';
    } else {
      state.habitItems.forEach((item, idx) => {
        const isDone = Boolean(checked[idx]);
        const li = document.createElement('li');
        li.className = `habit-item ${isDone ? 'completed' : ''}`;
        li.innerHTML = `
          <input type="checkbox" class="habit-checkbox" data-habit-idx="${idx}" ${isDone ? 'checked' : ''} aria-label="Отметить: ${escapeHtml(item.title)}">
          <input type="time" class="habit-time-input" data-habit-time-idx="${idx}" value="${escapeHtml(item.time)}" aria-label="Время для ${escapeHtml(item.title)}">
          <span class="habit-title">${escapeHtml(item.title)}</span>
          <button type="button" class="icon-delete" data-delete-habit="${idx}" title="Удалить привычку" aria-label="Удалить привычку">✕</button>
        `;
        listEl.appendChild(li);
      });
    }

    const doneCount = checked.filter(Boolean).length;
    const pct = state.habitItems.length > 0 ? Math.round((doneCount / state.habitItems.length) * 100) : 0;
    document.getElementById('routine-progress-pill').textContent = `Выполнено: ${pct}% (${doneCount}/${state.habitItems.length})`;

    // Timeline 06:00 - 23:00
    const timelineEl = document.getElementById('routine-timeline');
    timelineEl.innerHTML = '';
    for (let hour = 6; hour <= 23; hour++) {
      const hourPrefix = String(hour).padStart(2, '0');
      const slotItems = state.habitItems
        .map((item, idx) => ({ ...item, done: Boolean(checked[idx]) }))
        .filter(item => item.time.startsWith(`${hourPrefix}:`));

      const allDone = slotItems.length > 0 && slotItems.every(i => i.done);
      const slot = document.createElement('div');
      slot.className = `timeline-slot ${slotItems.length > 0 ? 'has-item' : ''} ${allDone ? 'is-done' : ''}`;

      const tagsHtml = slotItems.length > 0
        ? slotItems.map(i => `<span class="timeline-tag">${i.done ? '✅ ' : ''}${escapeHtml(i.time)} ${escapeHtml(i.title)}</span>`).join('')
        : '<span class="muted small-text">—</span>';

      slot.innerHTML = `
        <span class="timeline-hour">${hourPrefix}:00</span>
        <div class="timeline-tasks">${tagsHtml}</div>
      `;
      timelineEl.appendChild(slot);
    }
  }

  // ---------- Nutrition ----------

  function renderNutrition() {
    const today = getTodayKey();
    const { deficit, waterNorm } = calculateNutritionMetrics();
    const meals = state.meals[today] || [];

    const totals = meals.reduce((acc, m) => {
      acc.calories += Number(m.calories) || 0;
      acc.protein += Number(m.protein) || 0;
      acc.fat += Number(m.fat) || 0;
      acc.carbs += Number(m.carbs) || 0;
      return acc;
    }, { calories: 0, protein: 0, fat: 0, carbs: 0 });

    document.getElementById('nutr-calories-eaten').textContent = totals.calories;
    document.getElementById('nutr-calories-norm').textContent = deficit;
    const calPct = Math.min(100, Math.round((totals.calories / deficit) * 100));
    const calBar = document.getElementById('nutr-calories-bar');
    calBar.style.width = `${calPct}%`;
    calBar.className = `progress-fill ${totals.calories > deficit ? 'danger' : 'green'}`;

    document.getElementById('nutr-protein').textContent = totals.protein.toFixed(1);
    document.getElementById('nutr-fat').textContent = totals.fat.toFixed(1);
    document.getElementById('nutr-carbs').textContent = totals.carbs.toFixed(1);

    const water = Number(state.water[today]) || 0;
    document.getElementById('nutr-water-amount').textContent = water;
    document.getElementById('nutr-water-norm').textContent = waterNorm;
    document.getElementById('nutr-water-bar').style.width = `${Math.min(100, Math.round((water / waterNorm) * 100))}%`;

    // Meal list
    const mealListEl = document.getElementById('meal-list');
    if (meals.length === 0) {
      mealListEl.innerHTML = '<div class="empty-state">Добавьте первый приём пищи за сегодня.</div>';
    } else {
      const sortedMeals = meals
        .map((m, idx) => ({ ...m, idx }))
        .sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      mealListEl.innerHTML = sortedMeals.map(m => `
        <div class="list-item">
          <div class="list-item-main">
            <span class="list-item-title">${escapeHtml(m.name)}</span>
            <span class="list-item-meta">
              ${escapeHtml(m.time)} · ${MEAL_TYPE_LABELS[m.type] || 'Приём пищи'} · ${m.portion ? `${m.portion} г · ` : ''}Б: ${m.protein || 0}г Ж: ${m.fat || 0}г У: ${m.carbs || 0}г
            </span>
          </div>
          <div class="list-item-right">
            <strong>${m.calories} ккал</strong>
            <button type="button" class="icon-delete" data-delete-meal="${m.idx}" title="Удалить" aria-label="Удалить приём пищи">✕</button>
          </div>
        </div>
      `).join('');
    }
  }

  function renderFoodGuides() {
    const healthyEl = document.getElementById('healthy-foods-guide');
    healthyEl.innerHTML = HEALTHY_FOODS.map(group => `
      <div>
        <div class="food-category-title">${escapeHtml(group.category)}</div>
        <div class="food-chips">
          ${group.items.map((item, idx) => `
            <button type="button" class="food-chip" data-food-cat="${escapeHtml(group.category)}" data-food-name="${escapeHtml(item.name)}" title="${item.calories} ккал на 100 г">
              ${escapeHtml(item.name)} (${item.calories} ккал)
            </button>
          `).join('')}
        </div>
      </div>
    `).join('');

    const restrictedEl = document.getElementById('restricted-foods-list');
    restrictedEl.innerHTML = RESTRICTED_FOODS
      .map(name => `<li class="restricted-pill">✕ ${escapeHtml(name)}</li>`)
      .join('');
  }

  // ---------- Workouts ----------

  function renderWorkouts() {
    // Weekly plan
    const todayDow = new Date().getDay();
    const tbody = document.querySelector('#workout-plan-table tbody');
    tbody.innerHTML = WEEKLY_WORKOUT_PLAN.map(row => `
      <tr class="${row.dayIndex === todayDow ? 'today-row' : ''}">
        <td>${row.day}${row.dayIndex === todayDow ? ' (сегодня)' : ''}</td>
        <td>${escapeHtml(row.type)}</td>
        <td>${escapeHtml(row.duration)}</td>
        <td>${escapeHtml(row.intensity)}</td>
      </tr>
    `).join('');

    // Days without workout
    const daysWithout = getDaysWithoutWorkout();
    const badgeEl = document.getElementById('no-workout-badge');
    const warnEl = document.getElementById('no-workout-warning');
    if (daysWithout === null) {
      badgeEl.textContent = 'Тренировок пока нет';
      badgeEl.className = 'status-pill';
      warnEl.classList.add('hidden');
    } else if (daysWithout === 0) {
      badgeEl.textContent = 'Тренировка сегодня выполнена!';
      badgeEl.className = 'status-pill';
      warnEl.classList.add('hidden');
    } else {
      badgeEl.textContent = `Дней без тренировок: ${daysWithout}`;
      badgeEl.className = `status-pill ${daysWithout > 2 ? 'warning' : ''}`;
      if (daysWithout > 2) {
        document.getElementById('days-without-workout').textContent = daysWithout;
        warnEl.classList.remove('hidden');
      } else {
        warnEl.classList.add('hidden');
      }
    }

    // History list
    const workouts = getWorkoutsList();
    const listEl = document.getElementById('workout-list');
    if (workouts.length === 0) {
      listEl.innerHTML = '<div class="empty-state">Добавьте первую тренировку, чтобы отслеживать активность.</div>';
    } else {
      listEl.innerHTML = workouts.map(w => `
        <div class="list-item">
          <div class="list-item-main">
            <span class="list-item-title">${WORKOUT_TYPE_LABELS[w.type] || w.type} — ${w.duration} мин</span>
            <span class="list-item-meta">
              ${formatDisplayDate(w.date)} · Интенсивность: ${INTENSITY_LABELS[w.intensity] || w.intensity} · Самочувствие: ${w.feeling || 4}/5
              ${w.notes ? `· «${escapeHtml(w.notes)}»` : ''}
            </span>
          </div>
          <div class="list-item-right">
            <strong>−${w.caloriesBurned || 0} ккал</strong>
            <button type="button" class="icon-delete" data-delete-workout-date="${escapeHtml(w.date)}" data-delete-workout-idx="${w.idx}" title="Удалить" aria-label="Удалить тренировку">✕</button>
          </div>
        </div>
      `).join('');
    }
  }

  // ---------- Rest Timer ----------

  function updateTimerDisplay() {
    const min = String(Math.floor(timerRemainingSeconds / 60)).padStart(2, '0');
    const sec = String(timerRemainingSeconds % 60).padStart(2, '0');
    document.getElementById('rest-timer-display').textContent = `${min}:${sec}`;
  }

  function playTimerBeep() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    } catch {
      // AudioContext might be blocked
    }
  }

  function startRestTimer() {
    if (timerInterval) return;
    if (timerRemainingSeconds <= 0) {
      timerRemainingSeconds = timerTotalSeconds;
    }
    timerInterval = setInterval(() => {
      timerRemainingSeconds -= 1;
      updateTimerDisplay();
      if (timerRemainingSeconds <= 0) {
        clearInterval(timerInterval);
        timerInterval = null;
        playTimerBeep();
        showToast('Время отдыха вышло! Можно начинать подход.', 'success');
      }
    }, 1000);
  }

  function pauseRestTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function resetRestTimer(seconds) {
    pauseRestTimer();
    if (typeof seconds === 'number') {
      timerTotalSeconds = seconds;
    }
    timerRemainingSeconds = timerTotalSeconds;
    updateTimerDisplay();
  }

  // ---------- Sleep ----------

  function updateSleepPreview() {
    const bedtime = document.getElementById('sleep-bedtime').value;
    const wakeUp = document.getElementById('sleep-wakeup').value;
    const mins = calculateSleepDurationMinutes(bedtime, wakeUp);
    document.getElementById('sleep-duration-preview').textContent = formatMinutes(mins);
    const badge = document.getElementById('sleep-norm-badge');
    const hours = mins / 60;
    if (hours >= 7 && hours <= 9) {
      badge.textContent = 'В норме (7–9 ч)';
      badge.className = 'badge green';
    } else if (hours >= 6 && hours < 7) {
      badge.textContent = 'Маловато';
      badge.className = 'badge warn';
    } else {
      badge.textContent = hours < 6 ? 'Недосып' : 'Больше 9 ч';
      badge.className = 'badge danger';
    }
  }

  function renderSleepStars(rating) {
    selectedSleepQuality = rating;
    document.querySelectorAll('#sleep-stars .star-btn').forEach(btn => {
      btn.classList.toggle('active', Number(btn.dataset.star) <= rating);
    });
  }

  function renderSleep() {
    const entries = Object.entries(state.sleep)
      .map(([date, data]) => ({ date, ...data }))
      .sort((a, b) => b.date.localeCompare(a.date));

    const last7 = entries.slice(0, 7);
    if (last7.length > 0) {
      const avgMins = Math.round(
        last7.reduce((sum, s) => sum + calculateSleepDurationMinutes(s.bedtime, s.wakeUp), 0) / last7.length
      );
      const avgQuality = (
        last7.reduce((sum, s) => sum + (Number(s.quality) || 0), 0) / last7.length
      ).toFixed(1);
      document.getElementById('sleep-avg-duration').textContent = formatMinutes(avgMins);
      document.getElementById('sleep-avg-quality').textContent = `${avgQuality} / 5 ★`;
    } else {
      document.getElementById('sleep-avg-duration').textContent = '—';
      document.getElementById('sleep-avg-quality').textContent = '—';
    }

    const listEl = document.getElementById('sleep-history-list');
    if (entries.length === 0) {
      listEl.innerHTML = '<div class="empty-state">Записей сна пока нет. Отметьте сегодняшний сон слева.</div>';
    } else {
      listEl.innerHTML = entries.slice(0, 14).map(s => {
        const mins = calculateSleepDurationMinutes(s.bedtime, s.wakeUp);
        return `
          <div class="list-item">
            <div class="list-item-main">
              <span class="list-item-title">${formatDisplayDate(s.date)}</span>
              <span class="list-item-meta">${escapeHtml(s.bedtime)} → ${escapeHtml(s.wakeUp)} · ${'★'.repeat(s.quality || 0)}</span>
            </div>
            <div class="list-item-right">
              <strong>${formatMinutes(mins)}</strong>
              <button type="button" class="icon-delete" data-delete-sleep="${escapeHtml(s.date)}" title="Удалить" aria-label="Удалить запись сна">✕</button>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  // ---------- Progress & Weight Chart ----------

  function renderProgress() {
    const currentWeight = getLatestWeight();
    const targetWeight = state.profile.targetWeight;
    const startWeight = state.weightLog.length > 0 ? state.weightLog[0].weight : state.profile.weight;

    document.getElementById('prog-current-weight').textContent = `${currentWeight} кг`;
    document.getElementById('prog-target-weight').textContent = `${targetWeight} кг`;

    let goalPct = 0;
    if (startWeight > targetWeight) {
      goalPct = Math.max(0, Math.min(100, Math.round(((startWeight - currentWeight) / (startWeight - targetWeight)) * 100)));
    } else if (currentWeight <= targetWeight) {
      goalPct = 100;
    }
    document.getElementById('prog-goal-percent').textContent = `${goalPct}%`;
    document.getElementById('prog-goal-bar').style.width = `${goalPct}%`;

    const bmi = calculateBMI(currentWeight, state.profile.height);
    if (bmi) {
      document.getElementById('prog-bmi').textContent = bmi.toFixed(1);
      document.getElementById('prog-bmi-category').textContent = getBMICategory(bmi);
    }

    // Measurements summary
    const measEl = document.getElementById('measurements-summary');
    if (state.measurements.length > 0) {
      const last = state.measurements[state.measurements.length - 1];
      const parts = [];
      if (last.waist) parts.push(`Талия: ${last.waist} см`);
      if (last.hips) parts.push(`Бёдра: ${last.hips} см`);
      if (last.chest) parts.push(`Грудь: ${last.chest} см`);
      measEl.textContent = parts.length > 0 ? `Последние замеры (${formatDisplayDate(last.date)}): ${parts.join(', ')}` : '';
    } else {
      measEl.textContent = '';
    }

    // Weight history
    const historyEl = document.getElementById('weight-history-list');
    const sortedDesc = [...state.weightLog].sort((a, b) => b.date.localeCompare(a.date));
    if (sortedDesc.length === 0) {
      historyEl.innerHTML = '<div class="empty-state">Записей веса пока нет. Добавьте первое измерение.</div>';
    } else {
      historyEl.innerHTML = sortedDesc.map(item => `
        <div class="list-item">
          <div class="list-item-main">
            <span class="list-item-title">${formatDisplayDate(item.date)}</span>
          </div>
          <div class="list-item-right">
            <strong>${item.weight} кг</strong>
            <button type="button" class="icon-delete" data-delete-weight="${escapeHtml(item.date)}" title="Удалить" aria-label="Удалить запись веса">✕</button>
          </div>
        </div>
      `).join('');
    }

    drawWeightChart();
  }

  function drawWeightChart() {
    const canvas = document.getElementById('weight-chart');
    const emptyEl = document.getElementById('weight-chart-empty');
    if (!canvas || !emptyEl) return;

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);
    const cutoffStr = cutoff.toISOString().slice(0, 10);

    const points = [...state.weightLog]
      .filter(p => p.date >= cutoffStr)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (points.length < 2) {
      emptyEl.classList.remove('hidden');
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    emptyEl.classList.add('hidden');

    const rect = canvas.parentElement.getBoundingClientRect();
    const width = rect.width || 500;
    const height = rect.height || 280;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const pad = { top: 20, right: 20, bottom: 34, left: 46 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const weights = points.map(p => p.weight);
    const target = state.profile.targetWeight;
    let minW = Math.min(...weights, target) - 1;
    let maxW = Math.max(...weights, target) + 1;
    if (maxW - minW < 2) {
      minW -= 1;
      maxW += 1;
    }

    const xForIndex = i => pad.left + (i / (points.length - 1)) * plotW;
    const yForWeight = w => pad.top + ((maxW - w) / (maxW - minW)) * plotH;

    const styles = getComputedStyle(document.documentElement);
    const borderColor = styles.getPropertyValue('--border').trim() || '#E6E9EF';
    const mutedColor = styles.getPropertyValue('--text-muted').trim() || '#666666';
    const surfaceColor = styles.getPropertyValue('--surface').trim() || '#FFFFFF';
    const accentColor = styles.getPropertyValue('--accent').trim() || '#4CAF50';
    const secondaryColor = styles.getPropertyValue('--secondary').trim() || '#2196F3';

    // Grid lines
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.fillStyle = mutedColor;
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const val = minW + ((maxW - minW) * i) / steps;
      const y = yForWeight(val);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.fillText(val.toFixed(1), pad.left - 8, y);
    }

    // Target line
    const targetY = yForWeight(target);
    ctx.save();
    ctx.strokeStyle = secondaryColor;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(pad.left, targetY);
    ctx.lineTo(width - pad.right, targetY);
    ctx.stroke();
    ctx.restore();

    // Area fill
    ctx.beginPath();
    points.forEach((p, i) => {
      const x = xForIndex(i);
      const y = yForWeight(p.weight);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(xForIndex(points.length - 1), pad.top + plotH);
    ctx.lineTo(xForIndex(0), pad.top + plotH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(76, 175, 80, 0.14)';
    ctx.fill();

    // Line
    ctx.beginPath();
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.5;
    points.forEach((p, i) => {
      const x = xForIndex(i);
      const y = yForWeight(p.weight);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Points & X labels
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    points.forEach((p, i) => {
      const x = xForIndex(i);
      const y = yForWeight(p.weight);

      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = surfaceColor;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = accentColor;
      ctx.stroke();

      if (i === 0 || i === points.length - 1 || points.length <= 6) {
        ctx.fillStyle = mutedColor;
        ctx.fillText(p.date.slice(5), x, pad.top + plotH + 8);
      }
    });
  }

  // ---------- Settings ----------

  function renderSettings() {
    const p = state.profile;
    document.getElementById('prof-gender').value = p.gender;
    document.getElementById('prof-age').value = p.age;
    document.getElementById('prof-height').value = p.height;
    document.getElementById('prof-weight').value = p.weight;
    document.getElementById('prof-target-weight').value = p.targetWeight;
    document.getElementById('prof-activity').value = p.activity;

    const { bmr, tdee, deficit } = calculateNutritionMetrics();
    document.getElementById('calc-bmr').textContent = `${bmr} ккал`;
    document.getElementById('calc-tdee').textContent = `${tdee} ккал`;
    document.getElementById('calc-deficit').textContent = `${deficit} ккал`;
  }

  // ---------- Event Handlers ----------

  function bindEvents() {
    const page = getCurrentPage();

    // Dashboard
    if (page === 'dashboard') {
      document.getElementById('refresh-quote-btn')?.addEventListener('click', () => {
        currentQuoteIndex = (currentQuoteIndex + 1) % QUOTES.length;
        document.getElementById('daily-quote').textContent = QUOTES[currentQuoteIndex];
      });

      document.getElementById('quick-water-btn')?.addEventListener('click', () => {
        addWater(250);
      });
    }

    // Routine
    if (page === 'routine') {
    document.getElementById('habit-list').addEventListener('change', e => {
      const today = getTodayKey();
      if (e.target.matches('[data-habit-idx]')) {
        const idx = Number(e.target.dataset.habitIdx);
        const arr = getTodayHabitsArray();
        arr[idx] = e.target.checked;
        state.habits[today] = arr;
        saveState();
        renderRoutine();
        apiRequest('PUT', `/api/habits/logs/${encodeURIComponent(today)}`, { completed: arr });
      } else if (e.target.matches('[data-habit-time-idx]')) {
        const idx = Number(e.target.dataset.habitTimeIdx);
        if (/^\d{2}:\d{2}$/.test(e.target.value)) {
          state.habitItems[idx].time = e.target.value;
          saveState();
          renderRoutine();
          apiRequest('PATCH', `/api/habits/items/${encodeURIComponent(state.habitItems[idx].id)}`, { time: e.target.value });
          showToast('Время привычки обновлено');
        }
      }
    });

    document.getElementById('habit-list').addEventListener('click', e => {
      const delBtn = e.target.closest('[data-delete-habit]');
      if (!delBtn) return;
      const idx = Number(delBtn.dataset.deleteHabit);
      const item = state.habitItems[idx];
      if (!confirm(`Удалить привычку «${item.title}»?`)) return;
      state.habitItems.splice(idx, 1);
      for (const dateKey of Object.keys(state.habits)) {
        if (Array.isArray(state.habits[dateKey])) {
          state.habits[dateKey].splice(idx, 1);
        }
      }
      saveState();
      renderRoutine();
      apiRequest('DELETE', `/api/habits/items/${encodeURIComponent(item.id)}`);
      showToast('Привычка удалена');
    });

    document.getElementById('add-habit-form').addEventListener('submit', e => {
      e.preventDefault();
      const timeInput = document.getElementById('new-habit-time');
      const titleInput = document.getElementById('new-habit-title');
      const errEl = document.getElementById('habit-form-error');
      const title = titleInput.value.trim();

      if (!title) {
        errEl.textContent = 'Введите название привычки.';
        return;
      }
      errEl.textContent = '';
      const newHabit = {
        id: `h_${Date.now()}`,
        time: timeInput.value || '09:00',
        title
      };
      state.habitItems.push(newHabit);
      titleInput.value = '';
      saveState();
      renderRoutine();
      apiRequest('POST', '/api/habits/items', newHabit);
      showToast('Привычка добавлена');
    });
    }

    // Nutrition
    if (page === 'nutrition') {
    document.querySelectorAll('[data-water]').forEach(btn => {
      btn.addEventListener('click', () => {
        addWater(Number(btn.dataset.water));
      });
    });

    document.getElementById('reset-water-btn').addEventListener('click', () => {
      if (!confirm('Сбросить счётчик воды за сегодня?')) return;
      const today = getTodayKey();
      state.water[today] = 0;
      saveState();
      renderNutrition();
      apiRequest('PUT', `/api/water/${encodeURIComponent(today)}`, { amount: 0 });
      showToast('Счётчик воды сброшен');
    });

    document.getElementById('meal-form').addEventListener('submit', e => {
      e.preventDefault();
      const errEl = document.getElementById('meal-form-error');
      const time = document.getElementById('meal-time').value;
      const type = document.getElementById('meal-type').value;
      const name = document.getElementById('meal-name').value.trim();
      const portion = Number(document.getElementById('meal-portion').value);
      const calories = Number(document.getElementById('meal-calories').value);
      const protein = Number(document.getElementById('meal-protein').value) || 0;
      const fat = Number(document.getElementById('meal-fat').value) || 0;
      const carbs = Number(document.getElementById('meal-carbs').value) || 0;

      if (!name) {
        errEl.textContent = 'Укажите название блюда.';
        return;
      }
      if (!Number.isFinite(calories) || calories < 0 || document.getElementById('meal-calories').value === '') {
        errEl.textContent = 'Укажите корректное количество калорий.';
        return;
      }
      errEl.textContent = '';

      const today = getTodayKey();
      if (!Array.isArray(state.meals[today])) state.meals[today] = [];
      const newMeal = {
        time: time || getCurrentTimeInput(),
        type,
        name,
        portion: Number.isFinite(portion) && portion > 0 ? portion : 100,
        calories: Math.round(calories),
        protein: Number(protein.toFixed(1)),
        fat: Number(fat.toFixed(1)),
        carbs: Number(carbs.toFixed(1))
      };
      state.meals[today].push(newMeal);

      document.getElementById('meal-name').value = '';
      document.getElementById('meal-calories').value = '';
      document.getElementById('meal-protein').value = '';
      document.getElementById('meal-fat').value = '';
      document.getElementById('meal-carbs').value = '';

      saveState();
      renderNutrition();
      apiRequest('POST', '/api/meals', { date: today, ...newMeal }).then(res => {
        if (res && res.id) {
          newMeal.id = res.id;
          saveState();
        }
      });
      showToast('Приём пищи добавлен');
    });

    document.getElementById('meal-list').addEventListener('click', e => {
      const delBtn = e.target.closest('[data-delete-meal]');
      if (!delBtn) return;
      if (!confirm('Удалить этот приём пищи?')) return;
      const idx = Number(delBtn.dataset.deleteMeal);
      const today = getTodayKey();
      if (Array.isArray(state.meals[today])) {
        const [removed] = state.meals[today].splice(idx, 1);
        saveState();
        renderNutrition();
        if (removed && removed.id) {
          apiRequest('DELETE', `/api/meals/${encodeURIComponent(removed.id)}`);
        }
        showToast('Приём пищи удалён');
      }
    });

    document.getElementById('healthy-foods-guide').addEventListener('click', e => {
      const chip = e.target.closest('.food-chip');
      if (!chip) return;
      const cat = HEALTHY_FOODS.find(g => g.category === chip.dataset.foodCat);
      const item = cat && cat.items.find(i => i.name === chip.dataset.foodName);
      if (!item) return;

      document.getElementById('meal-name').value = item.name;
      document.getElementById('meal-portion').value = 100;
      document.getElementById('meal-calories').value = item.calories;
      document.getElementById('meal-protein').value = item.protein;
      document.getElementById('meal-fat').value = item.fat;
      document.getElementById('meal-carbs').value = item.carbs;
      document.getElementById('meal-name').focus();
      showToast(`Подставлено: ${item.name} (100 г)`);
    });
    }

    // Workouts
    if (page === 'workouts') {
    document.getElementById('workout-form').addEventListener('submit', e => {
      e.preventDefault();
      const errEl = document.getElementById('workout-form-error');
      const date = document.getElementById('workout-date').value || getTodayKey();
      const type = document.getElementById('workout-type').value;
      const duration = Number(document.getElementById('workout-duration').value);
      const intensity = document.getElementById('workout-intensity').value;
      const caloriesBurned = Number(document.getElementById('workout-calories').value);
      const feeling = Number(document.getElementById('workout-feeling').value);
      const notes = document.getElementById('workout-notes').value.trim();

      if (!Number.isFinite(duration) || duration <= 0) {
        errEl.textContent = 'Укажите длительность тренировки больше 0 минут.';
        return;
      }
      if (!Number.isFinite(caloriesBurned) || caloriesBurned < 0) {
        errEl.textContent = 'Укажите корректное количество потраченных ккал.';
        return;
      }
      errEl.textContent = '';

      const workoutObj = {
        type,
        duration: Math.round(duration),
        intensity,
        caloriesBurned: Math.round(caloriesBurned),
        feeling,
        notes
      };

      const existing = state.workouts[date];
      if (!existing) {
        state.workouts[date] = workoutObj;
      } else if (Array.isArray(existing)) {
        existing.push(workoutObj);
      } else {
        state.workouts[date] = [existing, workoutObj];
      }

      document.getElementById('workout-notes').value = '';
      saveState();
      renderWorkouts();
      apiRequest('POST', '/api/workouts', { date, ...workoutObj }).then(res => {
        if (res && res.id) {
          workoutObj.id = res.id;
          saveState();
        }
      });
      showToast('Тренировка сохранена');
    });

    document.getElementById('workout-list').addEventListener('click', e => {
      const delBtn = e.target.closest('[data-delete-workout-date]');
      if (!delBtn) return;
      if (!confirm('Удалить запись о тренировке?')) return;
      const date = delBtn.dataset.deleteWorkoutDate;
      const idx = Number(delBtn.dataset.deleteWorkoutIdx);

      let removed = null;
      if (idx === -1) {
        removed = state.workouts[date];
        delete state.workouts[date];
      } else if (Array.isArray(state.workouts[date])) {
        removed = state.workouts[date].splice(idx, 1)[0];
        if (state.workouts[date].length === 0) delete state.workouts[date];
      }
      saveState();
      renderWorkouts();
      if (removed && removed.id) {
        apiRequest('DELETE', `/api/workouts/${encodeURIComponent(removed.id)}`);
      }
      showToast('Тренировка удалена');
    });

    // Rest timer
    document.querySelectorAll('[data-timer-sec]').forEach(btn => {
      btn.addEventListener('click', () => {
        resetRestTimer(Number(btn.dataset.timerSec));
      });
    });
    document.getElementById('timer-start-btn').addEventListener('click', startRestTimer);
    document.getElementById('timer-pause-btn').addEventListener('click', pauseRestTimer);
    document.getElementById('timer-reset-btn').addEventListener('click', () => resetRestTimer());
    }

    // Sleep
    if (page === 'sleep') {
    document.getElementById('sleep-bedtime').addEventListener('input', updateSleepPreview);
    document.getElementById('sleep-wakeup').addEventListener('input', updateSleepPreview);

    document.getElementById('sleep-stars').addEventListener('click', e => {
      const btn = e.target.closest('.star-btn');
      if (!btn) return;
      renderSleepStars(Number(btn.dataset.star));
    });

    document.getElementById('sleep-form').addEventListener('submit', e => {
      e.preventDefault();
      const errEl = document.getElementById('sleep-form-error');
      const date = document.getElementById('sleep-date').value || getTodayKey();
      const bedtime = document.getElementById('sleep-bedtime').value;
      const wakeUp = document.getElementById('sleep-wakeup').value;

      if (!bedtime || !wakeUp) {
        errEl.textContent = 'Укажите время отбоя и подъёма.';
        return;
      }
      errEl.textContent = '';

      state.sleep[date] = {
        bedtime,
        wakeUp,
        quality: selectedSleepQuality
      };

      saveState();
      renderSleep();
      renderSleepReminder();
      apiRequest('PUT', `/api/sleep/${encodeURIComponent(date)}`, state.sleep[date]);
      showToast('Запись сна сохранена');
    });

    document.getElementById('sleep-history-list').addEventListener('click', e => {
      const delBtn = e.target.closest('[data-delete-sleep]');
      if (!delBtn) return;
      if (!confirm('Удалить эту запись сна?')) return;
      const sleepDate = delBtn.dataset.deleteSleep;
      delete state.sleep[sleepDate];
      saveState();
      renderSleep();
      renderSleepReminder();
      apiRequest('DELETE', `/api/sleep/${encodeURIComponent(sleepDate)}`);
      showToast('Запись сна удалена');
    });
    }

    // Progress & Weight
    if (page === 'progress') {
    document.getElementById('weight-form').addEventListener('submit', e => {
      e.preventDefault();
      const errEl = document.getElementById('weight-form-error');
      const date = document.getElementById('weight-date').value || getTodayKey();
      const weight = Number(document.getElementById('weight-value').value);

      if (!Number.isFinite(weight) || weight < 20 || weight > 350) {
        errEl.textContent = 'Введите корректный вес (от 20 до 350 кг).';
        return;
      }
      errEl.textContent = '';

      const existingIdx = state.weightLog.findIndex(item => item.date === date);
      const rounded = Number(weight.toFixed(1));
      if (existingIdx !== -1) {
        state.weightLog[existingIdx].weight = rounded;
      } else {
        state.weightLog.push({ date, weight: rounded });
      }
      state.weightLog.sort((a, b) => a.date.localeCompare(b.date));
      state.profile.weight = getLatestWeight();

      saveState();
      renderAll();
      apiRequest('PUT', '/api/weight', { date, weight: rounded });
      showToast('Вес сохранён');
    });

    document.getElementById('weight-history-list').addEventListener('click', e => {
      const delBtn = e.target.closest('[data-delete-weight]');
      if (!delBtn) return;
      if (!confirm('Удалить запись веса?')) return;
      const date = delBtn.dataset.deleteWeight;
      state.weightLog = state.weightLog.filter(item => item.date !== date);
      saveState();
      renderAll();
      apiRequest('DELETE', `/api/weight/${encodeURIComponent(date)}`);
      showToast('Запись веса удалена');
    });

    document.getElementById('measurements-form').addEventListener('submit', e => {
      e.preventDefault();
      const waist = Number(document.getElementById('meas-waist').value) || null;
      const hips = Number(document.getElementById('meas-hips').value) || null;
      const chest = Number(document.getElementById('meas-chest').value) || null;
      const errEl = document.getElementById('measurements-form-error');

      if (!waist && !hips && !chest) {
        errEl.textContent = 'Заполните хотя бы один замер.';
        return;
      }
      errEl.textContent = '';
      const meas = { date: getTodayKey(), waist, hips, chest };
      state.measurements.push(meas);
      saveState();
      renderProgress();
      apiRequest('POST', '/api/measurements', meas);
      showToast('Замеры сохранены');
    });
    }

    // Settings
    if (page === 'settings') {
    document.getElementById('profile-form').addEventListener('submit', e => {
      e.preventDefault();
      const errEl = document.getElementById('profile-form-error');
      const gender = document.getElementById('prof-gender').value;
      const age = Number(document.getElementById('prof-age').value);
      const height = Number(document.getElementById('prof-height').value);
      const weight = Number(document.getElementById('prof-weight').value);
      const targetWeight = Number(document.getElementById('prof-target-weight').value);
      const activity = document.getElementById('prof-activity').value;

      if (age < 14 || age > 110 || height < 100 || height > 250 || weight < 25 || weight > 350 || targetWeight < 25 || targetWeight > 350) {
        errEl.textContent = 'Проверьте корректность введённых параметров тела.';
        return;
      }
      errEl.textContent = '';

      state.profile = { gender, age, height, weight, targetWeight, activity };
      saveState();
      renderAll();
      apiRequest('PUT', '/api/profile', state.profile);
      showToast('Профиль и нормы калорий обновлены');
    });

    document.getElementById('export-json-btn').addEventListener('click', () => {
      const dataStr = JSON.stringify(state, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `zozh-tracker-backup-${getTodayKey()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Данные экспортированы в JSON');
    });

    document.getElementById('import-json-input').addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed || typeof parsed !== 'object' || !parsed.profile) {
            throw new Error('Неверный формат файла');
          }
          state = normalizeState(parsed);
          saveState();
          renderAll();
          apiRequest('PUT', '/api/state', state);
          showToast('Данные успешно импортированы');
        } catch {
          showToast('Ошибка: некорректный JSON-файл', 'error');
        } finally {
          e.target.value = '';
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('reset-all-btn').addEventListener('click', () => {
      if (!confirm('Вы уверены, что хотите удалить все данные? Это действие необратимо.')) return;
      localStorage.removeItem(STORAGE_KEY);
      state = createDefaultState();
      saveState();
      renderAll();
      apiRequest('DELETE', '/api/state');
      showToast('Все данные сброшены');
    });
    }

    window.addEventListener('resize', () => {
      if (getCurrentPage() === 'progress') {
        drawWeightChart();
      }
    });

    document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
      btn.addEventListener('click', toggleTheme);
    });

    document.querySelectorAll('[data-logout-btn]').forEach(btn => {
      btn.addEventListener('click', async () => {
        await apiRequest('POST', '/api/auth/logout');
        currentUser = null;
        window.location.replace('auth.html');
      });
    });
  }

  function renderUserCard() {
    const card = document.getElementById('sidebar-user-card');
    if (!currentUser) return;
    if (card) {
      document.getElementById('current-user-name').textContent = currentUser.name;
      document.getElementById('current-user-email').textContent = currentUser.email;
      card.classList.remove('hidden');
    }
    document.querySelectorAll('.logout-mobile-btn').forEach(btn => btn.classList.remove('hidden'));
  }

  function initAuthPage() {
    applyTheme(getActiveTheme());
    document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
      btn.addEventListener('click', toggleTheme);
    });

    if (USE_API) {
      fetch('/api/auth/me', { credentials: 'same-origin' })
        .then(res => (res.ok ? window.location.replace('index.html') : null))
        .catch(() => {});
    }

    const tabs = document.querySelectorAll('.auth-tab');
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');

    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const mode = tab.dataset.authMode;
        tabs.forEach(t => {
          const isActive = t.dataset.authMode === mode;
          t.classList.toggle('active', isActive);
          t.setAttribute('aria-selected', String(isActive));
        });
        loginForm.classList.toggle('hidden', mode !== 'login');
        registerForm.classList.toggle('hidden', mode !== 'register');
      });
    });

    loginForm.addEventListener('submit', async e => {
      e.preventDefault();
      const errEl = document.getElementById('login-error');
      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;

      if (!email || !password) {
        errEl.textContent = 'Введите email и пароль.';
        return;
      }
      errEl.textContent = '';

      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ email, password })
        });
        const data = await res.json();
        if (!res.ok) {
          errEl.textContent = data.error || 'Ошибка входа.';
          return;
        }
        window.location.replace('index.html');
      } catch {
        errEl.textContent = 'Сервер недоступен. Запустите node server.js.';
      }
    });

    registerForm.addEventListener('submit', async e => {
      e.preventDefault();
      const errEl = document.getElementById('register-error');
      const name = document.getElementById('reg-name').value.trim();
      const email = document.getElementById('reg-email').value.trim();
      const password = document.getElementById('reg-password').value;
      const confirmPass = document.getElementById('reg-password-confirm').value;

      if (name.length < 2) {
        errEl.textContent = 'Укажите имя (минимум 2 символа).';
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errEl.textContent = 'Укажите корректный email.';
        return;
      }
      if (password.length < 6) {
        errEl.textContent = 'Пароль должен содержать минимум 6 символов.';
        return;
      }
      if (password !== confirmPass) {
        errEl.textContent = 'Пароли не совпадают.';
        return;
      }
      errEl.textContent = '';

      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ name, email, password })
        });
        const data = await res.json();
        if (!res.ok) {
          errEl.textContent = data.error || 'Ошибка регистрации.';
          return;
        }
        window.location.replace('index.html');
      } catch {
        errEl.textContent = 'Сервер недоступен. Запустите node server.js.';
      }
    });
  }

  function getActiveTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // ignore storage errors
    }
    return 'light';
  }

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    if (isDark) {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }

    document.querySelectorAll('[data-theme-toggle]').forEach(btn => {
      const iconEl = btn.querySelector('.theme-icon');
      const labelEl = btn.querySelector('.theme-label');
      if (iconEl && labelEl) {
        iconEl.textContent = isDark ? '☀️' : '🌙';
        labelEl.textContent = isDark ? 'Светлая тема' : 'Тёмная тема';
      } else {
        btn.textContent = isDark ? '☀️' : '🌙';
      }
      btn.setAttribute('aria-pressed', String(isDark));
    });

    if (getCurrentPage() === 'progress') {
      drawWeightChart();
    }
  }

  function toggleTheme() {
    const nextTheme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(THEME_KEY, nextTheme);
    } catch {
      // ignore storage errors
    }
    applyTheme(nextTheme);
  }

  function addWater(ml) {
    const today = getTodayKey();
    state.water[today] = (Number(state.water[today]) || 0) + ml;
    saveState();
    renderAll();
    apiRequest('PUT', `/api/water/${encodeURIComponent(today)}`, { amount: state.water[today] });
    showToast(`+${ml} мл воды добавлено`);
  }

  // ---------- Init ----------

  async function init() {
    const today = getTodayKey();
    const page = getCurrentPage();
    activeTab = page;

    if (page === 'auth') {
      initAuthPage();
      return;
    }

    if (USE_API) {
      try {
        const authRes = await fetch('/api/auth/me', { credentials: 'same-origin' });
        if (!authRes.ok) {
          window.location.replace('auth.html');
          return;
        }
        const authData = await authRes.json();
        currentUser = authData.user;
        state = loadState();
        renderUserCard();
      } catch {
        window.location.replace('auth.html');
        return;
      }
    }

    if (page === 'nutrition') {
      document.getElementById('meal-time').value = getCurrentTimeInput();
      renderFoodGuides();
    } else if (page === 'workouts') {
      document.getElementById('workout-date').value = today;
      updateTimerDisplay();
    } else if (page === 'sleep') {
      document.getElementById('sleep-date').value = today;
      updateSleepPreview();
      renderSleepStars(selectedSleepQuality);
    } else if (page === 'progress') {
      document.getElementById('weight-date').value = today;
    }

    applyTheme(getActiveTheme());
    bindEvents();
    renderAll();
    if (USE_API) {
      await syncFromServer();
    }

    // Check sleep reminder every minute
    setInterval(renderSleepReminder, 60000);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
