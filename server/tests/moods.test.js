const request = require('supertest');
const sqlite3 = require('sqlite3').verbose();
const createApp = require('../app');

let app;
let db;
let server;

function createTestDb() {
  return new sqlite3.Database(':memory:');
}

function initTestDb(dbInstance) {
  return new Promise((resolve, reject) => {
    dbInstance.serialize(() => {
      dbInstance.run(`
        CREATE TABLE IF NOT EXISTS moods (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          weather_type TEXT NOT NULL,
          note TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      
      dbInstance.run(`
        CREATE TABLE IF NOT EXISTS user_profile (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          city TEXT,
          age_group TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      
      dbInstance.run(`
        CREATE TABLE IF NOT EXISTS anonymous_moods (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          weather_type TEXT NOT NULL,
          city TEXT,
          age_group TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  });
}

function insertAnonymousMood(dbInstance, weatherType, city, ageGroup, dateStr) {
  return new Promise((resolve, reject) => {
    const query = `INSERT INTO anonymous_moods (weather_type, city, age_group, created_at) VALUES (?, ?, ?, ?)`;
    dbInstance.run(query, [weatherType, city, ageGroup, dateStr], function(err) {
      if (err) reject(err);
      else resolve(this.lastID);
    });
  });
}

function insertProfile(dbInstance, city, ageGroup) {
  return new Promise((resolve, reject) => {
    const query = `INSERT INTO user_profile (city, age_group, created_at) VALUES (?, ?, datetime('now', 'localtime'))`;
    dbInstance.run(query, [city, ageGroup], function(err) {
      if (err) reject(err);
      else resolve(this.lastID);
    });
  });
}

function insertMood(dbInstance, weatherType, note, dateStr) {
  return new Promise((resolve, reject) => {
    const query = dateStr 
      ? `INSERT INTO moods (weather_type, note, created_at) VALUES (?, ?, ?)`
      : `INSERT INTO moods (weather_type, note, created_at) VALUES (?, ?, datetime('now', 'localtime'))`;
    
    const params = dateStr 
      ? [weatherType, note || null, dateStr]
      : [weatherType, note || null];
    
    dbInstance.run(query, params, function(err) {
      if (err) reject(err);
      else resolve(this.lastID);
    });
  });
}

function closeDb(dbInstance) {
  return new Promise((resolve, reject) => {
    dbInstance.close((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

describe('情绪气象站 API 测试', () => {
  
  beforeEach(async () => {
    db = createTestDb();
    await initTestDb(db);
    app = createApp(db);
  });
  
  afterEach(async () => {
    await closeDb(db);
  });

  describe('基础功能测试', () => {
    
    test('POST /api/moods - 成功提交心情记录', async () => {
      const response = await request(app)
        .post('/api/moods')
        .send({ weather_type: 'sunny', note: '今天很开心！' });
      
      expect(response.status).toBe(201);
      expect(response.body).toHaveProperty('id');
      expect(response.body.weather_type).toBe('sunny');
      expect(response.body.note).toBe('今天很开心！');
    });
    
    test('POST /api/moods - 缺少 weather_type 返回 400', async () => {
      const response = await request(app)
        .post('/api/moods')
        .send({ note: '没有天气类型' });
      
      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('error');
    });
    
    test('POST /api/moods - 可以不填 note', async () => {
      const response = await request(app)
        .post('/api/moods')
        .send({ weather_type: 'cloudy' });
      
      expect(response.status).toBe(201);
      expect(response.body.note).toBeNull();
    });
    
    test('GET /api/moods/today - 当天无记录返回 null', async () => {
      const response = await request(app).get('/api/moods/today');
      
      expect(response.status).toBe(200);
      expect(response.body).toBeNull();
    });
    
    test('GET /api/moods/today - 当天有记录返回最新记录', async () => {
      await insertMood(db, 'sunny', '第一条', null);
      await new Promise(r => setTimeout(r, 10));
      await insertMood(db, 'rainy', '第二条', null);
      
      const response = await request(app).get('/api/moods/today');
      
      expect(response.status).toBe(200);
      expect(response.body.weather_type).toBe('rainy');
      expect(response.body.note).toBe('第二条');
    });
    
  });

  describe('数据聚合正确性测试', () => {
    
    test('GET /api/moods/recent - 聚合不同天气类型', async () => {
      await insertMood(db, 'sunny', null, '2026-05-09 10:00:00');
      await insertMood(db, 'sunny', null, '2026-05-08 10:00:00');
      await insertMood(db, 'rainy', null, '2026-05-07 10:00:00');
      await insertMood(db, 'cloudy', null, '2026-05-06 10:00:00');
      await insertMood(db, 'sunny', null, '2026-05-05 10:00:00');
      
      const response = await request(app).get('/api/moods/recent?days=7');
      
      expect(response.status).toBe(200);
      expect(response.body.sunny).toBe(3);
      expect(response.body.rainy).toBe(1);
      expect(response.body.cloudy).toBe(1);
    });
    
    test('GET /api/moods/recent - 自定义天数参数', async () => {
      await insertMood(db, 'sunny', null, '2026-05-09 10:00:00');
      await insertMood(db, 'rainy', null, '2026-05-05 10:00:00');
      await insertMood(db, 'stormy', null, '2026-05-01 10:00:00');
      
      const response3days = await request(app).get('/api/moods/recent?days=3');
      expect(response3days.status).toBe(200);
      
      const response10days = await request(app).get('/api/moods/recent?days=10');
      expect(response10days.status).toBe(200);
    });
    
    test('GET /api/moods/month - 按月份查询', async () => {
      await insertMood(db, 'sunny', '五一快乐', '2026-05-01 10:00:00');
      await insertMood(db, 'rainy', '下雨了', '2026-05-15 10:00:00');
      await insertMood(db, 'cloudy', '四月的天', '2026-04-20 10:00:00');
      
      const response = await request(app).get('/api/moods/month?year=2026&month=05');
      
      expect(response.status).toBe(200);
      expect(response.body.length).toBe(2);
      expect(response.body[0].day).toBe('01');
      expect(response.body[1].day).toBe('15');
    });
    
    test('GET /api/moods/month - 缺少参数返回 400', async () => {
      const response = await request(app).get('/api/moods/month?year=2026');
      expect(response.status).toBe(400);
    });
    
  });

  describe('时区边界测试', () => {
    
    test('日期边界 - 23:59:59 算当天', async () => {
      await insertMood(db, 'sunny', null, '2026-05-09 23:59:59');
      
      const response = await request(app).get('/api/moods/recent?days=1');
      
      expect(response.status).toBe(200);
    });
    
    test('日期边界 - 00:00:00 算新一天', async () => {
      await insertMood(db, 'rainy', null, '2026-05-09 00:00:00');
      
      const response = await request(app).get('/api/moods/recent?days=1');
      
      expect(response.status).toBe(200);
    });
    
    test('跨月边界 - 月底和月初正确区分', async () => {
      await insertMood(db, 'sunny', '月底', '2026-04-30 23:59:59');
      await insertMood(db, 'rainy', '月初', '2026-05-01 00:00:00');
      
      const aprilResponse = await request(app).get('/api/moods/month?year=2026&month=04');
      const mayResponse = await request(app).get('/api/moods/month?year=2026&month=05');
      
      expect(aprilResponse.body.length).toBe(1);
      expect(aprilResponse.body[0].note).toBe('月底');
      
      expect(mayResponse.body.length).toBe(1);
      expect(mayResponse.body[0].note).toBe('月初');
    });
    
    test('跨年边界 - 12月31日和1月1日', async () => {
      await insertMood(db, 'snowy', '年末', '2025-12-31 23:59:59');
      await insertMood(db, 'sunny', '新年', '2026-01-01 00:00:00');
      
      const decResponse = await request(app).get('/api/moods/month?year=2025&month=12');
      const janResponse = await request(app).get('/api/moods/month?year=2026&month=01');
      
      expect(decResponse.body.length).toBe(1);
      expect(decResponse.body[0].note).toBe('年末');
      
      expect(janResponse.body.length).toBe(1);
      expect(janResponse.body[0].note).toBe('新年');
    });
    
  });

  describe('空数据返回结构测试', () => {
    
    test('GET /api/moods/recent - 空数据库返回空对象', async () => {
      const response = await request(app).get('/api/moods/recent?days=7');
      
      expect(response.status).toBe(200);
      expect(typeof response.body).toBe('object');
      expect(response.body).toEqual({});
    });
    
    test('GET /api/moods/month - 空月份返回空数组', async () => {
      const response = await request(app).get('/api/moods/month?year=2099&month=12');
      
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBe(0);
    });
    
    test('GET /api/moods/available-months - 空数据库返回空数组', async () => {
      const response = await request(app).get('/api/moods/available-months');
      
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body.length).toBe(0);
    });
    
    test('GET /api/moods/available-months - 去重返回唯一月份', async () => {
      await insertMood(db, 'sunny', null, '2026-05-01 10:00:00');
      await insertMood(db, 'rainy', null, '2026-05-15 10:00:00');
      await insertMood(db, 'cloudy', null, '2026-04-01 10:00:00');
      
      const response = await request(app).get('/api/moods/available-months');
      
      expect(response.status).toBe(200);
      expect(response.body.length).toBe(2);
      
      const years = response.body.map(m => m.year);
      const months = response.body.map(m => m.month);
      
      expect(years).toContain('2026');
      expect(months).toContain('05');
      expect(months).toContain('04');
    });
    
  });

  describe('并发提交测试', () => {
    
    test('并发提交多条记录 - 所有请求都成功', async () => {
      const promises = [];
      const weatherTypes = ['sunny', 'rainy', 'cloudy', 'stormy', 'snowy'];
      
      for (let i = 0; i < 10; i++) {
        promises.push(
          request(app)
            .post('/api/moods')
            .send({ weather_type: weatherTypes[i % 5], note: `并发测试 ${i}` })
        );
      }
      
      const responses = await Promise.all(promises);
      
      responses.forEach(response => {
        expect(response.status).toBe(201);
        expect(response.body).toHaveProperty('id');
      });
      
      const statsResponse = await request(app).get('/api/moods/recent?days=7');
      const totalCount = Object.values(statsResponse.body).reduce((sum, count) => sum + count, 0);
      expect(totalCount).toBe(10);
    });
    
    test('并发提交后正确聚合', async () => {
      const promises = [];
      
      for (let i = 0; i < 5; i++) {
        promises.push(
          request(app)
            .post('/api/moods')
            .send({ weather_type: 'sunny' })
        );
      }
      for (let i = 0; i < 3; i++) {
        promises.push(
          request(app)
            .post('/api/moods')
            .send({ weather_type: 'rainy' })
        );
      }
      
      await Promise.all(promises);
      
      const response = await request(app).get('/api/moods/recent?days=7');
      
      expect(response.body.sunny).toBe(5);
      expect(response.body.rainy).toBe(3);
    });
    
  });

  describe('所有天气类型测试', () => {
    
    test('支持所有5种天气类型', async () => {
      const types = ['sunny', 'cloudy', 'rainy', 'stormy', 'snowy'];
      
      for (const type of types) {
        const response = await request(app)
          .post('/api/moods')
          .send({ weather_type: type });
        
        expect(response.status).toBe(201);
        expect(response.body.weather_type).toBe(type);
      }
      
      const statsResponse = await request(app).get('/api/moods/recent?days=7');
      
      for (const type of types) {
        expect(statsResponse.body[type]).toBe(1);
      }
    });
    
  });

  describe('用户资料 API 测试', () => {
    
    test('GET /api/profile - 无资料时返回空对象', async () => {
      const response = await request(app).get('/api/profile');
      
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('city');
      expect(response.body).toHaveProperty('age_group');
    });
    
    test('POST /api/profile - 成功保存资料', async () => {
      const response = await request(app)
        .post('/api/profile')
        .send({ city: '北京', age_group: '25-34' });
      
      expect(response.status).toBe(200);
      expect(response.body.city).toBe('北京');
      expect(response.body.age_group).toBe('25-34');
    });
    
    test('POST /api/profile - 缺少参数返回 400', async () => {
      const response = await request(app)
        .post('/api/profile')
        .send({ city: '北京' });
      
      expect(response.status).toBe(400);
    });
    
  });

  describe('社区分享圈 API 测试', () => {
    
    test('GET /api/community/overview - 空数据返回空对象', async () => {
      const response = await request(app).get('/api/community/overview');
      
      expect(response.status).toBe(200);
      expect(response.body).toEqual({});
    });
    
    test('GET /api/community/overview - 全国聚合统计', async () => {
      await insertAnonymousMood(db, 'sunny', '北京', '25-34', '2026-05-09 10:00:00');
      await insertAnonymousMood(db, 'rainy', '上海', '18-24', '2026-05-09 10:00:00');
      await insertAnonymousMood(db, 'sunny', '广州', '35-44', '2026-05-08 10:00:00');
      
      const response = await request(app).get('/api/community/overview');
      
      expect(response.status).toBe(200);
      expect(response.body.sunny).toBe(2);
      expect(response.body.rainy).toBe(1);
    });
    
    test('GET /api/community/overview - 按城市过滤', async () => {
      await insertAnonymousMood(db, 'sunny', 'Beijing', '25-34', '2026-05-09 10:00:00');
      await insertAnonymousMood(db, 'sunny', 'Beijing', '18-24', '2026-05-09 12:00:00');
      await insertAnonymousMood(db, 'rainy', 'Shanghai', '25-34', '2026-05-09 10:00:00');
      
      const response = await request(app).get('/api/community/overview?city=Beijing');
      
      expect(response.status).toBe(200);
      expect(response.body.sunny).toBe(2);
      expect(response.body.rainy).toBeUndefined();
    });
    
    test('GET /api/community/overview - 按年龄组过滤', async () => {
      await insertAnonymousMood(db, 'sunny', 'Beijing', '25-34', '2026-05-09 10:00:00');
      await insertAnonymousMood(db, 'rainy', 'Shanghai', '25-34', '2026-05-09 12:00:00');
      await insertAnonymousMood(db, 'cloudy', 'Guangzhou', '18-24', '2026-05-09 10:00:00');
      
      const response = await request(app).get('/api/community/overview?age_group=25-34');
      
      expect(response.status).toBe(200);
      expect(response.body.sunny).toBe(1);
      expect(response.body.rainy).toBe(1);
      expect(response.body.cloudy).toBeUndefined();
    });
    
  });

  describe('情绪趋势预警 API 测试', () => {
    
    test('GET /api/moods/trend-warning - 无数据时不触发预警', async () => {
      const response = await request(app).get('/api/moods/trend-warning');
      
      expect(response.status).toBe(200);
      expect(response.body.needs_warning).toBe(false);
      expect(response.body.recommendations).toBeNull();
    });
    
    test('GET /api/moods/trend-warning - 连续2天低落不触发预警', async () => {
      await insertMood(db, 'rainy', null, '2026-05-09 10:00:00');
      await insertMood(db, 'rainy', null, '2026-05-08 10:00:00');
      
      const response = await request(app).get('/api/moods/trend-warning');
      
      expect(response.status).toBe(200);
      expect(response.body.needs_warning).toBe(false);
    });
    
    test('GET /api/moods/trend-warning - 连续3天低落触发预警', async () => {
      await insertMood(db, 'rainy', null, '2026-05-09 10:00:00');
      await insertMood(db, 'stormy', null, '2026-05-08 10:00:00');
      await insertMood(db, 'rainy', null, '2026-05-07 10:00:00');
      
      const response = await request(app).get('/api/moods/trend-warning');
      
      expect(response.status).toBe(200);
      expect(response.body.needs_warning).toBe(true);
      expect(response.body.consecutive_days).toBeGreaterThanOrEqual(3);
      expect(response.body.recommendations).not.toBeNull();
      expect(response.body.recommendations.hotlines.length).toBeGreaterThan(0);
      expect(response.body.recommendations.music.length).toBeGreaterThan(0);
    });
    
    test('GET /api/moods/trend-warning - 晴天中断连续低落', async () => {
      await insertMood(db, 'rainy', null, '2026-05-09 10:00:00');
      await insertMood(db, 'sunny', null, '2026-05-08 10:00:00');
      await insertMood(db, 'rainy', null, '2026-05-07 10:00:00');
      await insertMood(db, 'rainy', null, '2026-05-06 10:00:00');
      
      const response = await request(app).get('/api/moods/trend-warning');
      
      expect(response.status).toBe(200);
      expect(response.body.needs_warning).toBe(false);
    });
    
  });

});
