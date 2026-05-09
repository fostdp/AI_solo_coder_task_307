const API_BASE = '';

const weatherTypes = {
    sunny: { icon: '☀️', label: '晴天', desc: '开心、愉悦', color: '#FFD700' },
    cloudy: { icon: '⛅', label: '多云', desc: '平淡、普通', color: '#9CA3AF' },
    rainy: { icon: '🌧️', label: '雨天', desc: '低落、难过', color: '#60A5FA' },
    stormy: { icon: '⛈️', label: '暴风雨', desc: '愤怒、焦虑', color: '#6B7280' },
    snowy: { icon: '❄️', label: '雪天', desc: '平静、祥和', color: '#E5E7EB' }
};

let currentStats = null;
let animationIntervals = [];
let bubbleIntervalId = null;

document.addEventListener('DOMContentLoaded', () => {
    initializeApp();
    setupAnimationResumeListeners();
});

function setupAnimationResumeListeners() {
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && currentStats) {
            restartAnimations();
        }
    });
    
    window.addEventListener('pageshow', () => {
        if (currentStats) {
            restartAnimations();
        }
    });
    
    window.addEventListener('focus', () => {
        if (currentStats) {
            restartAnimations();
        }
    });
}

function restartAnimations() {
    clearAllAnimationIntervals();
    
    const allAnimations = document.querySelectorAll('.bubble, .raindrop, .cloud, .sun-ray');
    allAnimations.forEach(el => {
        const animation = el.style.animation;
        el.style.animation = 'none';
        el.offsetHeight;
        el.style.animation = animation;
    });
    
    if (currentStats) {
        renderWeatherBottle(currentStats);
    }
}

function clearAllAnimationIntervals() {
    animationIntervals.forEach(id => clearInterval(id));
    animationIntervals = [];
    
    if (bubbleIntervalId) {
        clearInterval(bubbleIntervalId);
        bubbleIntervalId = null;
    }
}

let currentReportData = null;
let currentReportYear = null;
let currentReportMonth = null;
let userProfile = null;

async function initializeApp() {
    await loadTodayMood();
    await loadRecentStats();
    await loadAvailableMonths();
    await loadUserProfile();
    await checkTrendWarning();
    setupEventListeners();
}

function setupEventListeners() {
    const form = document.getElementById('moodForm');
    form.addEventListener('submit', handleMoodSubmit);

    document.getElementById('viewReportBtn').addEventListener('click', handleViewReport);
    
    document.getElementById('saveProfileBtn').addEventListener('click', handleSaveProfile);
    
    document.querySelectorAll('input[name="filter"]').forEach(radio => {
        radio.addEventListener('change', handleFilterChange);
    });
    
    document.getElementById('exportWallpaperBtn').addEventListener('click', handleExportWallpaper);
}

async function loadTodayMood() {
    try {
        const response = await fetch(`${API_BASE}/api/moods/today`);
        const todayMood = await response.json();
        
        const todayStatus = document.getElementById('todayStatus');
        const moodForm = document.getElementById('moodForm');
        
        if (todayMood) {
            const weather = weatherTypes[todayMood.weather_type];
            todayStatus.innerHTML = `
                <p>今日心情已记录：${weather.icon} ${weather.label}</p>
                ${todayMood.note ? `<p style="margin-top: 10px; font-size: 0.95rem; opacity: 0.9;">"${todayMood.note}"</p>` : ''}
            `;
            todayStatus.style.display = 'block';
            moodForm.style.display = 'none';
        } else {
            todayStatus.style.display = 'none';
            moodForm.style.display = 'block';
        }
    } catch (error) {
        console.error('加载今日心情失败:', error);
        document.getElementById('moodForm').style.display = 'block';
    }
}

async function loadRecentStats() {
    try {
        const response = await fetch(`${API_BASE}/api/moods/recent?days=7`);
        const stats = await response.json();
        renderWeatherBottle(stats);
    } catch (error) {
        console.error('加载近期统计失败:', error);
        renderWeatherBottle({});
    }
}

async function handleMoodSubmit(e) {
    e.preventDefault();
    
    const form = e.target;
    const formData = new FormData(form);
    
    const data = {
        weather_type: formData.get('weather'),
        note: formData.get('note') || null,
        share_to_community: document.getElementById('share_to_community').checked
    };
    
    if (!data.weather_type) {
        alert('请选择一种天气来表示你的心情');
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE}/api/moods`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(data)
        });
        
        if (response.ok) {
            alert('心情已保存！');
            form.reset();
            await loadTodayMood();
            await loadRecentStats();
            await loadAvailableMonths();
            await checkTrendWarning();
        } else {
            const error = await response.json();
            alert('保存失败：' + (error.error || '未知错误'));
        }
    } catch (error) {
        console.error('保存心情失败:', error);
        alert('保存失败，请稍后重试');
    }
}

function renderWeatherBottle(stats) {
    clearAllAnimationIntervals();
    currentStats = stats;
    
    const total = Object.values(stats).reduce((sum, count) => sum + count, 0) || 1;
    
    const bubbleContainer = document.getElementById('bubbleContainer');
    const rainContainer = document.getElementById('rainContainer');
    const cloudContainer = document.getElementById('cloudContainer');
    const sunContainer = document.getElementById('sunContainer');
    
    bubbleContainer.innerHTML = '';
    rainContainer.innerHTML = '';
    cloudContainer.innerHTML = '';
    sunContainer.innerHTML = '';
    
    const sunnyCount = stats.sunny || 0;
    const rainyCount = stats.rainy || 0;
    const stormyCount = stats.stormy || 0;
    const cloudyCount = stats.cloudy || 0;
    const snowyCount = stats.snowy || 0;
    
    const rainIntensity = Math.min(1, (rainyCount + stormyCount) / total);
    const sunIntensity = Math.min(1, (sunnyCount + snowyCount) / total);
    const cloudIntensity = Math.min(1, (cloudyCount + stormyCount) / total);
    
    if (rainIntensity > 0.2) {
        const raindropCount = Math.floor(rainIntensity * 15);
        for (let i = 0; i < raindropCount; i++) {
            createRaindrop(rainContainer, i);
        }
    }
    
    if (sunIntensity > 0.2) {
        const sunRayCount = Math.floor(sunIntensity * 8);
        for (let i = 0; i < sunRayCount; i++) {
            createSunRay(sunContainer, i, sunRayCount);
        }
    }
    
    if (cloudIntensity > 0.3) {
        createCloud(cloudContainer, 30, 50, 60);
    }
    if (cloudIntensity > 0.6) {
        createCloud(cloudContainer, 80, 120, 70);
    }
    
    const bubbleCount = Math.floor(sunIntensity * 10) + 3;
    for (let i = 0; i < bubbleCount; i++) {
        setTimeout(() => createBubble(bubbleContainer), i * 500);
    }
    
    bubbleIntervalId = setInterval(() => {
        if (bubbleContainer.children.length < 12) {
            createBubble(bubbleContainer);
        }
    }, 2000);
    
    renderBottleStats(stats, total);
}

function createRaindrop(container, index) {
    const raindrop = document.createElement('div');
    raindrop.className = 'raindrop';
    raindrop.style.left = `${Math.random() * 100}%`;
    raindrop.style.animationDelay = `${index * 0.2}s`;
    raindrop.style.animationDuration = `${1 + Math.random()}s`;
    container.appendChild(raindrop);
    
    setTimeout(() => {
        raindrop.remove();
        createRaindrop(container, 0);
    }, 3000 + index * 500);
}

function createSunRay(container, index, total) {
    const ray = document.createElement('div');
    ray.className = 'sun-ray';
    const angle = (index / total) * 360;
    ray.style.transform = `translateX(-50%) rotate(${angle}deg) translateY(-20px)`;
    ray.style.animationDelay = `${index * 0.1}s`;
    container.appendChild(ray);
}

function createCloud(container, left, top, width) {
    const cloud = document.createElement('div');
    cloud.className = 'cloud';
    cloud.style.left = `${left}px`;
    cloud.style.top = `${top}px`;
    cloud.style.width = `${width}px`;
    cloud.style.height = `${width * 0.5}px`;
    cloud.style.animationDelay = `${Math.random() * 2}s`;
    container.appendChild(cloud);
}

function createBubble(container) {
    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    const size = 5 + Math.random() * 15;
    bubble.style.width = `${size}px`;
    bubble.style.height = `${size}px`;
    bubble.style.left = `${Math.random() * 80 + 10}%`;
    bubble.style.animationDuration = `${2 + Math.random() * 2}s`;
    container.appendChild(bubble);
    
    setTimeout(() => {
        bubble.remove();
    }, 4000);
}

function renderBottleStats(stats, total) {
    const statsContainer = document.getElementById('bottleStats');
    
    let html = '<p class="stats-title">近7天心情分布</p>';
    html += '<ul class="stats-list">';
    
    Object.keys(weatherTypes).forEach(type => {
        const weather = weatherTypes[type];
        const count = stats[type] || 0;
        const percentage = total > 0 ? (count / total) * 100 : 0;
        
        html += `
            <li class="stat-item">
                <span class="stat-label">
                    <span>${weather.icon}</span>
                    <span>${weather.label}</span>
                </span>
                <div class="stat-bar">
                    <div class="stat-bar-fill" style="width: ${percentage}%; background: ${weather.color};"></div>
                </div>
                <span class="stat-count">${count}</span>
            </li>
        `;
    });
    
    html += '</ul>';
    statsContainer.innerHTML = html;
}

async function loadAvailableMonths() {
    try {
        const response = await fetch(`${API_BASE}/api/moods/available-months`);
        const months = await response.json();
        
        const select = document.getElementById('monthSelect');
        const currentOption = select.value;
        select.innerHTML = '<option value="">请选择</option>';
        
        const now = new Date();
        for (let i = 0; i < 12; i++) {
            const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
            const year = date.getFullYear().toString();
            const month = (date.getMonth() + 1).toString().padStart(2, '0');
            const label = `${year}年${parseInt(month)}月`;
            const value = `${year}-${month}`;
            
            const hasData = months.some(m => m.year === year && m.month === month);
            const option = document.createElement('option');
            option.value = value;
            option.textContent = label + (hasData ? ' ✓' : '');
            select.appendChild(option);
        }
        
        if (currentOption) {
            select.value = currentOption;
        }
    } catch (error) {
        console.error('加载可用月份失败:', error);
    }
}

async function handleViewReport() {
    const select = document.getElementById('monthSelect');
    const value = select.value;
    
    if (!value) {
        alert('请选择一个月份');
        return;
    }
    
    const [year, month] = value.split('-');
    
    try {
        const response = await fetch(`${API_BASE}/api/moods/month?year=${year}&month=${month}`);
        const data = await response.json();
        
        renderHistoryReport(data, year, month);
    } catch (error) {
        console.error('加载月度报告失败:', error);
        alert('加载报告失败，请稍后重试');
    }
}

function renderHistoryReport(data, year, month) {
    const reportContainer = document.getElementById('historyReport');
    const summaryContainer = document.getElementById('reportSummary');
    const calendarContainer = document.getElementById('reportCalendar');
    
    reportContainer.style.display = 'block';
    
    currentReportData = data;
    currentReportYear = year;
    currentReportMonth = month;
    
    if (!data || data.length === 0) {
        summaryContainer.innerHTML = `
            <div style="text-align: center; padding: 40px 20px;">
                <div style="font-size: 3rem; margin-bottom: 15px;">📭</div>
                <h3 style="color: #667eea; margin-bottom: 10px;">${year}年${parseInt(month)}月心情报告</h3>
                <p style="color: #888; font-size: 1rem; line-height: 1.6;">
                    这个月还没有心情记录哦~<br>
                    开始记录每天的心情，<br>
                    让气象瓶充满你的情绪吧！
                </p>
            </div>
        `;
        calendarContainer.innerHTML = '';
        return;
    }
    
    const stats = {};
    const dayMap = {};
    
    data.forEach(record => {
        stats[record.weather_type] = (stats[record.weather_type] || 0) + 1;
        dayMap[parseInt(record.day)] = record;
    });
    
    let summaryHtml = `<h3>${year}年${parseInt(month)}月心情报告</h3>`;
    summaryHtml += '<div class="report-stats">';
    
    Object.keys(weatherTypes).forEach(type => {
        const weather = weatherTypes[type];
        const count = stats[type] || 0;
        
        summaryHtml += `
            <div class="report-stat">
                <div class="report-stat-icon">${weather.icon}</div>
                <div class="report-stat-count">${count}</div>
                <div class="report-stat-label">${weather.label}</div>
            </div>
        `;
    });
    
    summaryHtml += '</div>';
    summaryContainer.innerHTML = summaryHtml;
    
    renderCalendar(calendarContainer, year, month, dayMap);
}

function renderCalendar(container, year, month, dayMap) {
    const daysInMonth = new Date(year, month, 0).getDate();
    const firstDay = new Date(year, month - 1, 1).getDay();
    
    const weekDays = ['日', '一', '二', '三', '四', '五', '六'];
    
    let html = '<div class="calendar-month">';
    
    weekDays.forEach(day => {
        html += `<div class="calendar-header">${day}</div>`;
    });
    
    for (let i = 0; i < firstDay; i++) {
        html += '<div class="calendar-day empty"></div>';
    }
    
    for (let day = 1; day <= daysInMonth; day++) {
        const record = dayMap[day];
        
        if (record) {
            const weather = weatherTypes[record.weather_type];
            html += `
                <div class="calendar-day has-record" 
                     style="background: ${weather.color}20;"
                     onclick="showDayDetail(${year}, ${month}, ${day}, '${record.weather_type}', ${record.note ? `'${escapeHtml(record.note)}'` : 'null'})">
                    <span class="calendar-day-num">${day}</span>
                    <span class="calendar-day-weather">${weather.icon}</span>
                </div>
            `;
        } else {
            html += `
                <div class="calendar-day empty">
                    <span class="calendar-day-num">${day}</span>
                </div>
            `;
        }
    }
    
    html += '</div>';
    container.innerHTML = html;
}

function showDayDetail(year, month, day, weatherType, note) {
    const existing = document.querySelector('.day-detail');
    if (existing) {
        existing.remove();
    }
    
    const weather = weatherTypes[weatherType];
    
    const detail = document.createElement('div');
    detail.className = 'day-detail';
    detail.innerHTML = `
        <button class="day-detail-close" onclick="this.parentElement.remove()">×</button>
        <div class="day-detail-date">${year}年${month}月${day}日</div>
        <div class="day-detail-weather">${weather.icon} ${weather.label}</div>
        ${note ? `<div class="day-detail-note">${note}</div>` : '<div class="day-detail-note" style="color: #aaa;">没有文字记录</div>'}
    `;
    
    document.body.appendChild(detail);
    
    detail.style.left = '50%';
    detail.style.top = '50%';
    detail.style.transform = 'translate(-50%, -50%)';
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

async function loadUserProfile() {
    try {
        const response = await fetch(`${API_BASE}/api/profile`);
        userProfile = await response.json();
        
        const profileSetup = document.getElementById('profileSetup');
        const communityContent = document.getElementById('communityContent');
        
        if (userProfile && userProfile.city && userProfile.age_group) {
            profileSetup.style.display = 'none';
            communityContent.style.display = 'block';
            loadCommunityOverview('city');
        } else {
            profileSetup.style.display = 'block';
            communityContent.style.display = 'none';
        }
    } catch (error) {
        console.error('加载用户资料失败:', error);
    }
}

async function handleSaveProfile() {
    const city = document.getElementById('citySelect').value;
    const ageGroup = document.getElementById('ageGroupSelect').value;
    
    if (!city || !ageGroup) {
        alert('请选择城市和年龄段');
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE}/api/profile`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ city, age_group: ageGroup })
        });
        
        if (response.ok) {
            userProfile = await response.json();
            await loadUserProfile();
            alert('资料已保存！');
        } else {
            const error = await response.json();
            alert('保存失败：' + (error.error || '未知错误'));
        }
    } catch (error) {
        console.error('保存资料失败:', error);
        alert('保存失败，请稍后重试');
    }
}

async function loadCommunityOverview(filterType) {
    if (!userProfile) return;
    
    try {
        let url = `${API_BASE}/api/community/overview?`;
        
        if (filterType === 'city') {
            url += `city=${encodeURIComponent(userProfile.city)}`;
        } else if (filterType === 'age') {
            url += `age_group=${encodeURIComponent(userProfile.age_group)}`;
        }
        
        const response = await fetch(url);
        const stats = await response.json();
        renderCommunityOverview(stats, filterType);
    } catch (error) {
        console.error('加载社区概览失败:', error);
    }
}

function renderCommunityOverview(stats, filterType) {
    const container = document.getElementById('communityOverview');
    const total = Object.values(stats).reduce((sum, count) => sum + count, 0);
    
    let filterLabel = '';
    if (filterType === 'city') {
        filterLabel = `🎯 同城市民 (${userProfile.city}) 近7天心情`;
    } else if (filterType === 'age') {
        filterLabel = `👥 同龄伙伴 (${userProfile.age_group}岁) 近7天心情`;
    } else {
        filterLabel = '🌍 全国用户近7天心情';
    }
    
    if (total === 0) {
        container.innerHTML = `
            <div class="community-title">${filterLabel}</div>
            <div class="community-empty">
                这个分类还没有心情数据，<br>
                快去分享你的心情吧！
            </div>
        `;
        return;
    }
    
    let html = `<div class="community-title">${filterLabel} - 共 ${total} 条</div>`;
    html += '<div class="community-stats">';
    
    Object.keys(weatherTypes).forEach(type => {
        const weather = weatherTypes[type];
        const count = stats[type] || 0;
        
        html += `
            <div class="community-stat-item">
                <div class="community-stat-icon">${weather.icon}</div>
                <div class="community-stat-count">${count}</div>
                <div class="community-stat-label">${weather.label}</div>
            </div>
        `;
    });
    
    html += '</div>';
    container.innerHTML = html;
}

function handleFilterChange(e) {
    loadCommunityOverview(e.target.value);
}

async function checkTrendWarning() {
    try {
        const response = await fetch(`${API_BASE}/api/moods/trend-warning`);
        const data = await response.json();
        
        const warningSection = document.getElementById('trendWarningSection');
        
        if (data.needs_warning) {
            warningSection.style.display = 'block';
            renderTrendWarning(data);
        } else {
            warningSection.style.display = 'none';
        }
    } catch (error) {
        console.error('检查情绪趋势失败:', error);
    }
}

function renderTrendWarning(data) {
    const container = document.getElementById('warningContent');
    
    const recs = data.recommendations;
    
    let html = `
        <div class="warning-header">
            <div class="warning-icon">😔</div>
            <div class="warning-title">检测到连续低落情绪</div>
            <div class="warning-days">已连续 ${data.consecutive_days} 天低落</div>
        </div>
        
        <div class="warning-recommendations">
            <div class="recommendation-section">
                <h4>📞 心理援助热线</h4>
                <ul class="recommendation-list">
    `;
    
    recs.hotlines.forEach(hotline => {
        html += `
            <li class="recommendation-item">
                <div class="recommendation-name">${hotline.name}</div>
                <div class="recommendation-phone">${hotline.phone}</div>
                <div class="recommendation-desc">${hotline.description}</div>
            </li>
        `;
    });
    
    html += `
                </ul>
            </div>
            
            <div class="recommendation-section">
                <h4>🎵 推荐放松音乐</h4>
                <ul class="recommendation-list">
    `;
    
    recs.music.forEach(song => {
        html += `
            <li class="recommendation-item">
                <div class="recommendation-name">${song.title}</div>
                <div class="recommendation-desc">${song.artist} · ${song.type}</div>
            </li>
        `;
    });
    
    html += `
                </ul>
            </div>
        </div>
    `;
    
    container.innerHTML = html;
}

function handleExportWallpaper() {
    if (!currentReportData || currentReportData.length === 0) {
        alert('当前月份没有心情记录可导出');
        return;
    }
    
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    
    canvas.width = 1080;
    canvas.height = 1920;
    
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, '#667eea');
    gradient.addColorStop(1, '#764ba2');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    ctx.fillStyle = 'white';
    ctx.font = 'bold 60px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🌦️ 情绪气象站', canvas.width / 2, 120);
    
    ctx.font = '36px -apple-system, sans-serif';
    ctx.fillText(`${currentReportYear}年${parseInt(currentReportMonth)}月心情日历`, canvas.width / 2, 180);
    
    const stats = {};
    const dayMap = {};
    currentReportData.forEach(record => {
        stats[record.weather_type] = (stats[record.weather_type] || 0) + 1;
        dayMap[parseInt(record.day)] = record;
    });
    
    ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.fillRect(60, 230, canvas.width - 120, 150);
    
    ctx.fillStyle = 'white';
    ctx.font = '32px -apple-system, sans-serif';
    ctx.textAlign = 'left';
    
    const weatherOrder = ['sunny', 'cloudy', 'rainy', 'stormy', 'snowy'];
    weatherOrder.forEach((type, i) => {
        const weather = weatherTypes[type];
        const count = stats[type] || 0;
        const x = 100 + (i % 5) * 200;
        const y = 275;
        ctx.font = '48px serif';
        ctx.fillText(weather.icon, x, y);
        ctx.font = '28px -apple-system, sans-serif';
        ctx.fillText(`${count}天`, x + 60, y);
    });
    
    const calendarY = 420;
    const cellSize = 130;
    const padding = 20;
    const startX = (canvas.width - (7 * cellSize + 6 * padding)) / 2;
    
    const weekDays = ['日', '一', '二', '三', '四', '五', '六'];
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.font = '28px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    weekDays.forEach((day, i) => {
        ctx.fillText(day, startX + i * (cellSize + padding) + cellSize / 2, calendarY);
    });
    
    const daysInMonth = new Date(currentReportYear, currentReportMonth, 0).getDate();
    const firstDay = new Date(currentReportYear, currentReportMonth - 1, 1).getDay();
    
    for (let day = 1; day <= daysInMonth; day++) {
        const index = firstDay + day - 1;
        const col = index % 7;
        const row = Math.floor(index / 7);
        
        const x = startX + col * (cellSize + padding);
        const y = calendarY + 40 + row * (cellSize + padding);
        
        const record = dayMap[day];
        if (record) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
            ctx.beginPath();
            ctx.arc(x + cellSize / 2, y + cellSize / 2, cellSize / 2, 0, Math.PI * 2);
            ctx.fill();
            
            const weather = weatherTypes[record.weather_type];
            ctx.font = '56px serif';
            ctx.fillText(weather.icon, x + cellSize / 2, y + cellSize / 2 + 20);
        }
        
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.font = '20px -apple-system, sans-serif';
        ctx.fillText(day.toString(), x + cellSize / 2, y + cellSize - 10);
    }
    
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.font = '24px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('用心记录每一天 · 情绪气象站', canvas.width / 2, canvas.height - 60);
    
    const link = document.createElement('a');
    link.download = `情绪气象站_${currentReportYear}${currentReportMonth}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
}
