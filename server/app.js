require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const cityList = [
  '北京', '上海', '广州', '深圳', '杭州', '南京', '成都', '武汉',
  '西安', '重庆', '天津', '苏州', '青岛', '厦门', '长沙', '郑州'
];

function getAgeGroup(age) {
  if (age < 18) return '0-17';
  if (age < 25) return '18-24';
  if (age < 35) return '25-34';
  if (age < 45) return '35-44';
  if (age < 55) return '45-54';
  return '55+';
}

function createApp(dbInstance) {
  const app = express();
  
  app.use(cors());
  app.use(express.json());
  
  const clientPath = path.join(__dirname, '..', 'client');
  app.use(express.static(clientPath));
  
  app.post('/api/moods', (req, res) => {
    const { weather_type, note, share_to_community } = req.body;
    
    if (!weather_type) {
      return res.status(400).json({ error: 'weather_type is required' });
    }
    
    const noteValue = note || null;
    const query = `INSERT INTO moods (weather_type, note, created_at) VALUES (?, ?, datetime('now', 'localtime'))`;
    
    dbInstance.run(query, [weather_type, noteValue], function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      
      if (share_to_community) {
        dbInstance.get(`SELECT * FROM user_profile ORDER BY id DESC LIMIT 1`, (err, profile) => {
          const city = profile ? profile.city : '未知';
          const ageGroup = profile ? profile.age_group : '未知';
          
          const anonQuery = `INSERT INTO anonymous_moods (weather_type, city, age_group, created_at) VALUES (?, ?, ?, datetime('now', 'localtime'))`;
          dbInstance.run(anonQuery, [weather_type, city, ageGroup]);
        });
      }
      
      res.status(201).json({ id: this.lastID, weather_type, note: noteValue });
    });
  });
  
  app.get('/api/moods/recent', (req, res) => {
    const days = parseInt(req.query.days) || 7;
    
    const now = new Date();
    const endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const startDate = new Date(endDate);
    startDate.setDate(startDate.getDate() - (days - 1));
    startDate.setHours(0, 0, 0, 0);
    
    const formatDate = (date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      const h = String(date.getHours()).padStart(2, '0');
      const mi = String(date.getMinutes()).padStart(2, '0');
      const s = String(date.getSeconds()).padStart(2, '0');
      return `${y}-${m}-${d} ${h}:${mi}:${s}`;
    };
    
    const query = `
      SELECT weather_type, COUNT(*) as count
      FROM moods
      WHERE date(created_at) BETWEEN date(?) AND date(?)
      GROUP BY weather_type
    `;
    
    dbInstance.all(query, [formatDate(startDate), formatDate(endDate)], (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      
      const result = {};
      rows.forEach(row => {
        result[row.weather_type] = row.count;
      });
      
      res.json(result);
    });
  });
  
  app.get('/api/moods/month', (req, res) => {
    const { year, month } = req.query;
    
    if (!year || !month) {
      return res.status(400).json({ error: 'year and month are required' });
    }
    
    const query = `
      SELECT 
        strftime('%d', created_at) as day,
        weather_type,
        note,
        created_at
      FROM moods
      WHERE strftime('%Y', created_at) = ? 
        AND strftime('%m', created_at) = ?
      ORDER BY created_at ASC
    `;
    
    dbInstance.all(query, [year, month], (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(rows);
    });
  });
  
  app.get('/api/moods/today', (req, res) => {
    const query = `
      SELECT * FROM moods
      WHERE date(created_at) = date('now', 'localtime')
      ORDER BY id DESC
      LIMIT 1
    `;
    
    dbInstance.get(query, (err, row) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(row || null);
    });
  });
  
  app.get('/api/moods/available-months', (req, res) => {
    const query = `
      SELECT DISTINCT
        strftime('%Y', created_at) as year,
        strftime('%m', created_at) as month
      FROM moods
      ORDER BY year DESC, month DESC
    `;
    
    dbInstance.all(query, (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(rows);
    });
  });
  
  app.get('/api/profile', (req, res) => {
    dbInstance.get(`SELECT * FROM user_profile ORDER BY id DESC LIMIT 1`, (err, row) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json(row || { city: null, age_group: null });
    });
  });
  
  app.post('/api/profile', (req, res) => {
    const { city, age_group } = req.body;
    
    if (!city || !age_group) {
      return res.status(400).json({ error: 'city and age_group are required' });
    }
    
    dbInstance.run(
      `INSERT INTO user_profile (city, age_group, created_at) VALUES (?, ?, datetime('now', 'localtime'))`,
      [city, age_group],
      function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        res.json({ id: this.lastID, city, age_group });
      }
    );
  });
  
  app.get('/api/community/overview', (req, res) => {
    const { city, age_group } = req.query;
    
    let query = `
      SELECT weather_type, COUNT(*) as count
      FROM anonymous_moods
      WHERE date(created_at) >= date('now', 'localtime', '-7 days')
    `;
    const params = [];
    
    if (city || age_group) {
      query += ' AND (1=1';
      if (city) {
        query += ' AND city = ?';
        params.push(city);
      }
      if (age_group) {
        query += ' AND age_group = ?';
        params.push(age_group);
      }
      query += ')';
    }
    
    query += ' GROUP BY weather_type';
    
    dbInstance.all(query, params, (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      
      const result = {};
      rows.forEach(row => {
        result[row.weather_type] = row.count;
      });
      
      res.json(result);
    });
  });
  
  app.get('/api/moods/trend-warning', (req, res) => {
    const days = 7;
    
    dbInstance.all(
      `SELECT date(created_at) as date, weather_type
       FROM moods
       WHERE date(created_at) >= date('now', 'localtime', '-' || ? || ' days')
       ORDER BY created_at ASC`,
      [days],
      (err, rows) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        
        const negativeTypes = ['rainy', 'stormy'];
        let consecutiveNegativeDays = 0;
        let maxConsecutive = 0;
        
        const moodByDate = {};
        rows.forEach(row => {
          moodByDate[row.date] = row.weather_type;
        });
        
        const today = new Date();
        for (let i = 0; i < days; i++) {
          const checkDate = new Date(today);
          checkDate.setDate(today.getDate() - i);
          const dateStr = `${checkDate.getFullYear()}-${String(checkDate.getMonth() + 1).padStart(2, '0')}-${String(checkDate.getDate()).padStart(2, '0')}`;
          
          const mood = moodByDate[dateStr];
          if (mood && negativeTypes.includes(mood)) {
            consecutiveNegativeDays++;
            maxConsecutive = Math.max(maxConsecutive, consecutiveNegativeDays);
          } else if (mood) {
            consecutiveNegativeDays = 0;
          }
        }
        
        const needsWarning = maxConsecutive >= 3;
        
        res.json({
          needs_warning: needsWarning,
          consecutive_days: maxConsecutive,
          recommendations: needsWarning ? {
            hotlines: [
              { name: '全国心理援助热线', phone: '400-161-9995', description: '24小时免费心理援助' },
              { name: '希望24热线', phone: '400-161-9995', description: '危机干预热线' }
            ],
            music: [
              { title: '舒缓钢琴曲', artist: 'Various Artists', type: '放松音乐' },
              { title: '大自然雨声', artist: 'Nature Sounds', type: '白噪音' }
            ]
          } : null
        });
      }
    );
  });
  
  return app;
}

module.exports = createApp;
