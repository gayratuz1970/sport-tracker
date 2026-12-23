'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createClient } = require('@libsql/client');

const DATA_DIR = path.join(__dirname, 'data');
const LOCAL_DB_URL = `file:${path.join(DATA_DIR, 'tracker.db').replace(/\\/g, '/')}`;

const DEFAULT_PROFILE = {
  gender: 'male',
  age: 30,
  height: 180,
  weight: 85,
  targetWeight: 75,
  activity: 'moderate'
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

const dbUrl = (process.env.TURSO_DATABASE_URL || '').trim() || LOCAL_DB_URL;
const isTurso = Boolean((process.env.TURSO_DATABASE_URL || '').trim());

if (dbUrl.startsWith('file:')) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const client = createClient({
  url: dbUrl,
  authToken: (process.env.TURSO_AUTH_TOKEN || '').trim() || undefined
});

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, keyHex] = String(storedHash || '').split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

async function ensureMultiUserSchema() {
  const tableInfo = await client.execute('PRAGMA table_info(profile)');
  if (tableInfo.rows.length > 0) {
    const hasUserId = tableInfo.rows.some(r => r.name === 'user_id');
    if (!hasUserId) {
      // Upgrade legacy single-user tables to multi-user schema
      await client.batch([
        'DROP TABLE IF EXISTS habit_logs',
        'DROP TABLE IF EXISTS habit_items',
        'DROP TABLE IF EXISTS meals',
        'DROP TABLE IF EXISTS water_logs',
        'DROP TABLE IF EXISTS workouts',
        'DROP TABLE IF EXISTS sleep_logs',
        'DROP TABLE IF EXISTS weight_logs',
        'DROP TABLE IF EXISTS measurements',
        'DROP TABLE IF EXISTS profile'
      ], 'write');
    }
  }
}

async function initDb() {
  await ensureMultiUserSchema();

  await client.batch([
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS profile (
      user_id INTEGER PRIMARY KEY,
      gender TEXT NOT NULL DEFAULT 'male',
      age INTEGER NOT NULL DEFAULT 30,
      height REAL NOT NULL DEFAULT 180,
      weight REAL NOT NULL DEFAULT 85,
      target_weight REAL NOT NULL DEFAULT 75,
      activity TEXT NOT NULL DEFAULT 'moderate'
    )`,
    `CREATE TABLE IF NOT EXISTS habit_items (
      id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      time TEXT NOT NULL,
      title TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, id)
    )`,
    `CREATE TABLE IF NOT EXISTS habit_logs (
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      habit_id TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, date, habit_id)
    )`,
    `CREATE TABLE IF NOT EXISTS meals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      portion REAL DEFAULT 100,
      calories INTEGER NOT NULL,
      protein REAL DEFAULT 0,
      fat REAL DEFAULT 0,
      carbs REAL DEFAULT 0
    )`,
    `CREATE TABLE IF NOT EXISTS water_logs (
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, date)
    )`,
    `CREATE TABLE IF NOT EXISTS workouts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      type TEXT NOT NULL,
      duration INTEGER NOT NULL,
      intensity TEXT NOT NULL,
      calories_burned INTEGER NOT NULL DEFAULT 0,
      feeling INTEGER NOT NULL DEFAULT 4,
      notes TEXT DEFAULT ''
    )`,
    `CREATE TABLE IF NOT EXISTS sleep_logs (
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      bedtime TEXT NOT NULL,
      wake_up TEXT NOT NULL,
      quality INTEGER NOT NULL DEFAULT 4,
      PRIMARY KEY (user_id, date)
    )`,
    `CREATE TABLE IF NOT EXISTS weight_logs (
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      weight REAL NOT NULL,
      PRIMARY KEY (user_id, date)
    )`,
    `CREATE TABLE IF NOT EXISTS measurements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      waist REAL,
      hips REAL,
      chest REAL
    )`
  ], 'write');
}

async function seedDefaultsForUser(userId) {
  const statements = [
    {
      sql: `INSERT OR IGNORE INTO profile (user_id, gender, age, height, weight, target_weight, activity)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [
        userId,
        DEFAULT_PROFILE.gender,
        DEFAULT_PROFILE.age,
        DEFAULT_PROFILE.height,
        DEFAULT_PROFILE.weight,
        DEFAULT_PROFILE.targetWeight,
        DEFAULT_PROFILE.activity
      ]
    },
    ...DEFAULT_HABITS.map((h, idx) => ({
      sql: 'INSERT OR IGNORE INTO habit_items (id, user_id, time, title, sort_order) VALUES (?, ?, ?, ?, ?)',
      args: [h.id, userId, h.time, h.title, idx]
    }))
  ];
  await client.batch(statements, 'write');
}

// ---------- Auth & Sessions ----------

async function createUser({ email, name, password }) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = await client.execute({
    sql: 'SELECT id FROM users WHERE email = ?',
    args: [normalizedEmail]
  });
  if (existing.rows.length > 0) {
    const err = new Error('Пользователь с таким email уже зарегистрирован');
    err.statusCode = 409;
    throw err;
  }

  const passwordHash = hashPassword(password);
  const res = await client.execute({
    sql: 'INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)',
    args: [normalizedEmail, String(name).trim(), passwordHash, new Date().toISOString()]
  });
  const userId = Number(res.lastInsertRowid);
  await seedDefaultsForUser(userId);
  return { id: userId, email: normalizedEmail, name: String(name).trim() };
}

async function authenticateUser({ email, password }) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const res = await client.execute({
    sql: 'SELECT id, email, name, password_hash FROM users WHERE email = ?',
    args: [normalizedEmail]
  });
  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  if (!verifyPassword(password, row.password_hash)) return null;
  return { id: Number(row.id), email: String(row.email), name: String(row.name) };
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await client.execute({
    sql: 'INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)',
    args: [token, userId, expiresAt]
  });
  return { token, expiresAt };
}

async function getUserBySessionToken(token) {
  if (!token) return null;
  const res = await client.execute({
    sql: `SELECT u.id, u.email, u.name, s.expires_at
          FROM sessions s
          JOIN users u ON u.id = s.user_id
          WHERE s.token = ?`,
    args: [token]
  });
  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await deleteSession(token);
    return null;
  }
  return { id: Number(row.id), email: String(row.email), name: String(row.name) };
}

async function deleteSession(token) {
  if (!token) return;
  await client.execute({
    sql: 'DELETE FROM sessions WHERE token = ?',
    args: [token]
  });
}

// ---------- User-Scoped Data ----------

async function getFullState(userId) {
  const [
    profileRes,
    habitItemsRes,
    habitLogRes,
    mealRes,
    waterRes,
    workoutRes,
    sleepRes,
    weightRes,
    measRes
  ] = await Promise.all([
    client.execute({ sql: 'SELECT gender, age, height, weight, target_weight AS targetWeight, activity FROM profile WHERE user_id = ?', args: [userId] }),
    client.execute({ sql: 'SELECT id, time, title FROM habit_items WHERE user_id = ? ORDER BY sort_order ASC, rowid ASC', args: [userId] }),
    client.execute({ sql: 'SELECT date, habit_id, completed FROM habit_logs WHERE user_id = ?', args: [userId] }),
    client.execute({ sql: 'SELECT id, date, time, type, name, portion, calories, protein, fat, carbs FROM meals WHERE user_id = ? ORDER BY time ASC, id ASC', args: [userId] }),
    client.execute({ sql: 'SELECT date, amount FROM water_logs WHERE user_id = ?', args: [userId] }),
    client.execute({ sql: 'SELECT id, date, type, duration, intensity, calories_burned AS caloriesBurned, feeling, notes FROM workouts WHERE user_id = ? ORDER BY date DESC, id ASC', args: [userId] }),
    client.execute({ sql: 'SELECT date, bedtime, wake_up AS wakeUp, quality FROM sleep_logs WHERE user_id = ?', args: [userId] }),
    client.execute({ sql: 'SELECT date, weight FROM weight_logs WHERE user_id = ? ORDER BY date ASC', args: [userId] }),
    client.execute({ sql: 'SELECT id, date, waist, hips, chest FROM measurements WHERE user_id = ? ORDER BY id ASC', args: [userId] })
  ]);

  const p = profileRes.rows[0]
    ? {
        gender: profileRes.rows[0].gender,
        age: Number(profileRes.rows[0].age),
        height: Number(profileRes.rows[0].height),
        weight: Number(profileRes.rows[0].weight),
        targetWeight: Number(profileRes.rows[0].targetWeight),
        activity: profileRes.rows[0].activity
      }
    : { ...DEFAULT_PROFILE };

  const habitItems = habitItemsRes.rows.map(r => ({
    id: String(r.id),
    time: String(r.time),
    title: String(r.title)
  }));

  const habitIdToIdx = new Map();
  habitItems.forEach((item, idx) => habitIdToIdx.set(item.id, idx));

  const habits = {};
  for (const row of habitLogRes.rows) {
    if (!habits[row.date]) {
      habits[row.date] = habitItems.map(() => false);
    }
    const idx = habitIdToIdx.get(row.habit_id);
    if (idx !== undefined) {
      habits[row.date][idx] = Boolean(row.completed);
    }
  }

  const meals = {};
  for (const row of mealRes.rows) {
    if (!meals[row.date]) meals[row.date] = [];
    meals[row.date].push({
      id: Number(row.id),
      time: row.time,
      type: row.type,
      name: row.name,
      portion: Number(row.portion),
      calories: Number(row.calories),
      protein: Number(row.protein),
      fat: Number(row.fat),
      carbs: Number(row.carbs)
    });
  }

  const water = {};
  for (const row of waterRes.rows) {
    water[row.date] = Number(row.amount);
  }

  const workouts = {};
  for (const row of workoutRes.rows) {
    const item = {
      id: Number(row.id),
      type: row.type,
      duration: Number(row.duration),
      intensity: row.intensity,
      caloriesBurned: Number(row.caloriesBurned),
      feeling: Number(row.feeling),
      notes: row.notes || ''
    };
    if (!workouts[row.date]) {
      workouts[row.date] = [item];
    } else {
      workouts[row.date].push(item);
    }
  }

  const sleep = {};
  for (const row of sleepRes.rows) {
    sleep[row.date] = {
      bedtime: row.bedtime,
      wakeUp: row.wakeUp,
      quality: Number(row.quality)
    };
  }

  const weightLog = weightRes.rows.map(r => ({
    date: String(r.date),
    weight: Number(r.weight)
  }));

  const measurements = measRes.rows.map(r => ({
    id: Number(r.id),
    date: String(r.date),
    waist: r.waist !== null ? Number(r.waist) : null,
    hips: r.hips !== null ? Number(r.hips) : null,
    chest: r.chest !== null ? Number(r.chest) : null
  }));

  return {
    profile: p,
    habitItems,
    habits,
    meals,
    water,
    workouts,
    sleep,
    weightLog,
    measurements
  };
}

async function updateProfile(userId, profile) {
  await client.execute({
    sql: `INSERT INTO profile (user_id, gender, age, height, weight, target_weight, activity)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            gender = excluded.gender,
            age = excluded.age,
            height = excluded.height,
            weight = excluded.weight,
            target_weight = excluded.target_weight,
            activity = excluded.activity`,
    args: [
      userId,
      profile.gender === 'female' ? 'female' : 'male',
      Number(profile.age),
      Number(profile.height),
      Number(profile.weight),
      Number(profile.targetWeight),
      String(profile.activity || 'moderate')
    ]
  });
}

async function addHabitItem(userId, item) {
  const maxOrderRes = await client.execute({
    sql: 'SELECT COALESCE(MAX(sort_order), -1) AS maxOrder FROM habit_items WHERE user_id = ?',
    args: [userId]
  });
  const nextOrder = (maxOrderRes.rows[0] ? Number(maxOrderRes.rows[0].maxOrder) : -1) + 1;
  await client.execute({
    sql: 'INSERT INTO habit_items (id, user_id, time, title, sort_order) VALUES (?, ?, ?, ?, ?)',
    args: [item.id, userId, item.time, item.title, nextOrder]
  });
}

async function updateHabitItemTime(userId, id, time) {
  await client.execute({
    sql: 'UPDATE habit_items SET time = ? WHERE user_id = ? AND id = ?',
    args: [time, userId, id]
  });
}

async function deleteHabitItem(userId, id) {
  await client.batch([
    { sql: 'DELETE FROM habit_logs WHERE user_id = ? AND habit_id = ?', args: [userId, id] },
    { sql: 'DELETE FROM habit_items WHERE user_id = ? AND id = ?', args: [userId, id] }
  ], 'write');
}

async function setHabitLogsForDate(userId, date, completedArray) {
  const habitRes = await client.execute({
    sql: 'SELECT id FROM habit_items WHERE user_id = ? ORDER BY sort_order ASC, rowid ASC',
    args: [userId]
  });
  if (habitRes.rows.length === 0) return;

  await client.batch(
    habitRes.rows.map((row, idx) => ({
      sql: `INSERT INTO habit_logs (user_id, date, habit_id, completed)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id, date, habit_id) DO UPDATE SET completed = excluded.completed`,
      args: [userId, date, String(row.id), completedArray[idx] ? 1 : 0]
    })),
    'write'
  );
}

async function addMeal(userId, date, meal) {
  const res = await client.execute({
    sql: `INSERT INTO meals (user_id, date, time, type, name, portion, calories, protein, fat, carbs)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      userId,
      date,
      meal.time,
      meal.type,
      meal.name,
      Number(meal.portion) || 100,
      Math.round(Number(meal.calories) || 0),
      Number(meal.protein) || 0,
      Number(meal.fat) || 0,
      Number(meal.carbs) || 0
    ]
  });
  return Number(res.lastInsertRowid);
}

async function deleteMeal(userId, id) {
  await client.execute({
    sql: 'DELETE FROM meals WHERE user_id = ? AND id = ?',
    args: [userId, Number(id)]
  });
}

async function setWater(userId, date, amount) {
  await client.execute({
    sql: `INSERT INTO water_logs (user_id, date, amount)
          VALUES (?, ?, ?)
          ON CONFLICT(user_id, date) DO UPDATE SET amount = excluded.amount`,
    args: [userId, date, Math.max(0, Math.round(Number(amount) || 0))]
  });
}

async function addWorkout(userId, date, workout) {
  const res = await client.execute({
    sql: `INSERT INTO workouts (user_id, date, type, duration, intensity, calories_burned, feeling, notes)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      userId,
      date,
      workout.type,
      Math.round(Number(workout.duration) || 0),
      workout.intensity,
      Math.round(Number(workout.caloriesBurned) || 0),
      Number(workout.feeling) || 4,
      String(workout.notes || '')
    ]
  });
  return Number(res.lastInsertRowid);
}

async function deleteWorkout(userId, id) {
  await client.execute({
    sql: 'DELETE FROM workouts WHERE user_id = ? AND id = ?',
    args: [userId, Number(id)]
  });
}

async function upsertSleep(userId, date, entry) {
  await client.execute({
    sql: `INSERT INTO sleep_logs (user_id, date, bedtime, wake_up, quality)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(user_id, date) DO UPDATE SET
            bedtime = excluded.bedtime,
            wake_up = excluded.wake_up,
            quality = excluded.quality`,
    args: [userId, date, entry.bedtime, entry.wakeUp, Number(entry.quality) || 4]
  });
}

async function deleteSleep(userId, date) {
  await client.execute({
    sql: 'DELETE FROM sleep_logs WHERE user_id = ? AND date = ?',
    args: [userId, date]
  });
}

async function upsertWeight(userId, date, weight) {
  const rounded = Number(Number(weight).toFixed(1));
  await client.batch([
    {
      sql: `INSERT INTO weight_logs (user_id, date, weight)
            VALUES (?, ?, ?)
            ON CONFLICT(user_id, date) DO UPDATE SET weight = excluded.weight`,
      args: [userId, date, rounded]
    },
    {
      sql: `UPDATE profile
            SET weight = (SELECT weight FROM weight_logs WHERE user_id = ? ORDER BY date DESC LIMIT 1)
            WHERE user_id = ?`,
      args: [userId, userId]
    }
  ], 'write');
}

async function deleteWeight(userId, date) {
  await client.execute({
    sql: 'DELETE FROM weight_logs WHERE user_id = ? AND date = ?',
    args: [userId, date]
  });
}

async function addMeasurement(userId, meas) {
  const res = await client.execute({
    sql: `INSERT INTO measurements (user_id, date, waist, hips, chest)
          VALUES (?, ?, ?, ?, ?)`,
    args: [
      userId,
      meas.date,
      meas.waist ? Number(meas.waist) : null,
      meas.hips ? Number(meas.hips) : null,
      meas.chest ? Number(meas.chest) : null
    ]
  });
  return Number(res.lastInsertRowid);
}

async function replaceFullState(userId, rawState) {
  const statements = [
    { sql: 'DELETE FROM habit_logs WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM habit_items WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM meals WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM water_logs WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM workouts WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM sleep_logs WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM weight_logs WHERE user_id = ?', args: [userId] },
    { sql: 'DELETE FROM measurements WHERE user_id = ?', args: [userId] }
  ];

  const prof = rawState.profile || DEFAULT_PROFILE;
  statements.push({
    sql: `INSERT INTO profile (user_id, gender, age, height, weight, target_weight, activity)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            gender = excluded.gender,
            age = excluded.age,
            height = excluded.height,
            weight = excluded.weight,
            target_weight = excluded.target_weight,
            activity = excluded.activity`,
    args: [
      userId,
      prof.gender === 'female' ? 'female' : 'male',
      Number(prof.age) || 30,
      Number(prof.height) || 180,
      Number(prof.weight) || 85,
      Number(prof.targetWeight) || 75,
      String(prof.activity || 'moderate')
    ]
  });

  const habitItems = Array.isArray(rawState.habitItems) && rawState.habitItems.length > 0
    ? rawState.habitItems
    : DEFAULT_HABITS;

  habitItems.forEach((h, idx) => {
    statements.push({
      sql: 'INSERT INTO habit_items (id, user_id, time, title, sort_order) VALUES (?, ?, ?, ?, ?)',
      args: [String(h.id || `h_${idx}`), userId, String(h.time || '08:00'), String(h.title || 'Привычка'), idx]
    });
  });

  if (rawState.habits && typeof rawState.habits === 'object') {
    for (const [date, arr] of Object.entries(rawState.habits)) {
      if (Array.isArray(arr)) {
        habitItems.forEach((h, idx) => {
          statements.push({
            sql: `INSERT INTO habit_logs (user_id, date, habit_id, completed)
                  VALUES (?, ?, ?, ?)
                  ON CONFLICT(user_id, date, habit_id) DO UPDATE SET completed = excluded.completed`,
            args: [userId, date, String(h.id || `h_${idx}`), arr[idx] ? 1 : 0]
          });
        });
      }
    }
  }

  if (rawState.meals && typeof rawState.meals === 'object') {
    for (const [date, list] of Object.entries(rawState.meals)) {
      if (Array.isArray(list)) {
        list.forEach(m => {
          statements.push({
            sql: `INSERT INTO meals (user_id, date, time, type, name, portion, calories, protein, fat, carbs)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
              userId,
              date,
              m.time || '12:00',
              m.type || 'lunch',
              m.name || 'Блюдо',
              Number(m.portion) || 100,
              Math.round(Number(m.calories) || 0),
              Number(m.protein) || 0,
              Number(m.fat) || 0,
              Number(m.carbs) || 0
            ]
          });
        });
      }
    }
  }

  if (rawState.water && typeof rawState.water === 'object') {
    for (const [date, amount] of Object.entries(rawState.water)) {
      statements.push({
        sql: `INSERT INTO water_logs (user_id, date, amount)
              VALUES (?, ?, ?)
              ON CONFLICT(user_id, date) DO UPDATE SET amount = excluded.amount`,
        args: [userId, date, Math.max(0, Math.round(Number(amount) || 0))]
      });
    }
  }

  if (rawState.workouts && typeof rawState.workouts === 'object') {
    for (const [date, entry] of Object.entries(rawState.workouts)) {
      const list = Array.isArray(entry) ? entry : (entry && typeof entry === 'object' ? [entry] : []);
      list.forEach(w => {
        statements.push({
          sql: `INSERT INTO workouts (user_id, date, type, duration, intensity, calories_burned, feeling, notes)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            userId,
            date,
            w.type || 'other',
            Math.round(Number(w.duration) || 0),
            w.intensity || 'medium',
            Math.round(Number(w.caloriesBurned) || 0),
            Number(w.feeling) || 4,
            String(w.notes || '')
          ]
        });
      });
    }
  }

  if (rawState.sleep && typeof rawState.sleep === 'object') {
    for (const [date, entry] of Object.entries(rawState.sleep)) {
      if (entry && entry.bedtime && entry.wakeUp) {
        statements.push({
          sql: `INSERT INTO sleep_logs (user_id, date, bedtime, wake_up, quality)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(user_id, date) DO UPDATE SET
                  bedtime = excluded.bedtime,
                  wake_up = excluded.wake_up,
                  quality = excluded.quality`,
          args: [userId, date, entry.bedtime, entry.wakeUp, Number(entry.quality) || 4]
        });
      }
    }
  }

  if (Array.isArray(rawState.weightLog)) {
    rawState.weightLog.forEach(item => {
      if (item && item.date && Number.isFinite(Number(item.weight))) {
        statements.push({
          sql: `INSERT INTO weight_logs (user_id, date, weight) VALUES (?, ?, ?)
                ON CONFLICT(user_id, date) DO UPDATE SET weight = excluded.weight`,
          args: [userId, item.date, Number(Number(item.weight).toFixed(1))]
        });
      }
    });
  }

  if (Array.isArray(rawState.measurements)) {
    rawState.measurements.forEach(m => {
      if (m && m.date) {
        statements.push({
          sql: 'INSERT INTO measurements (user_id, date, waist, hips, chest) VALUES (?, ?, ?, ?, ?)',
          args: [
            userId,
            m.date,
            m.waist ? Number(m.waist) : null,
            m.hips ? Number(m.hips) : null,
            m.chest ? Number(m.chest) : null
          ]
        });
      }
    });
  }

  await client.batch(statements, 'write');
}

async function resetAllData(userId) {
  await replaceFullState(userId, {
    profile: { ...DEFAULT_PROFILE },
    habitItems: DEFAULT_HABITS,
    habits: {},
    meals: {},
    water: {},
    workouts: {},
    sleep: {},
    weightLog: [],
    measurements: []
  });
}

module.exports = {
  dbUrl,
  isTurso,
  initDb,
  createUser,
  authenticateUser,
  createSession,
  getUserBySessionToken,
  deleteSession,
  getFullState,
  updateProfile,
  addHabitItem,
  updateHabitItemTime,
  deleteHabitItem,
  setHabitLogsForDate,
  addMeal,
  deleteMeal,
  setWater,
  addWorkout,
  deleteWorkout,
  upsertSleep,
  deleteSleep,
  upsertWeight,
  deleteWeight,
  addMeasurement,
  replaceFullState,
  resetAllData
};
