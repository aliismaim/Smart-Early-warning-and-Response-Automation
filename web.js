// ========== USER AUTHENTICATION ==========
const authData = {
    users: [
        { id: 1, username: 'admin', password: '12345', email: 'admin@sentra.com', createdAt: '2026-01-01' },
        { id: 2, username: 'user1', password: '12345', email: 'user1@sentra.com', createdAt: '2026-01-15' },
        { id: 3, username: 'user2', password: '12345', email: 'user2@sentra.com', createdAt: '2026-02-01' },
    ],
    loginHistory: [],
    currentUser: null
};

// ========== STATE MANAGEMENT ==========
const appState = {
    currentPage: 'dashboard',
    isDarkMode: localStorage.getItem('darkMode') === 'true',
    wsConnected: false,
    sensorData: [],
    currentTemp: null,
    currentHumidity: null,
    currentMQ: null,
    currentWater: null,
    currentEarthquake: null,
    currentEarthquakeIntensity: null,
    currentSecurity: 'safe',
    thresholds: {
        minTemp: parseFloat(localStorage.getItem('minTempThreshold')) || 15,
        maxTemp: parseFloat(localStorage.getItem('maxTempThreshold')) || 35,
        minHumidity: parseFloat(localStorage.getItem('minHumidityThreshold')) || 30,
        maxHumidity: parseFloat(localStorage.getItem('maxHumidityThreshold')) || 85,
        minMQ: parseFloat(localStorage.getItem('minMQThreshold')) || 0,
        maxMQ: parseFloat(localStorage.getItem('maxMQThreshold')) || 500,
        minWater: parseFloat(localStorage.getItem('minWaterThreshold')) || 20,
        maxWater: parseFloat(localStorage.getItem('maxWaterThreshold')) || 150,
        maxEarthquake: parseFloat(localStorage.getItem('maxEarthquakeThreshold')) || 5.0,
        maxEarthquakeFreq: parseFloat(localStorage.getItem('maxEarthquakeFreqThreshold')) || 10,
    },
    wsUrl: localStorage.getItem('wsUrl') || 'ws://localhost:8080',
};

let ws = null;
let tempChart = null;
let humidityChart = null;
let mqChart = null;
let historyChart = null;

// ========== INITIALIZATION ==========
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    checkLoginStatus();
});

// ========== LOGIN MANAGEMENT ==========
function checkLoginStatus() {
    const savedUser = localStorage.getItem('currentUser');
    if (savedUser) {
        authData.currentUser = JSON.parse(savedUser);
        showApp();
        initApp();
    } else {
        showLogin();
    }
}

function showLogin() {
    document.getElementById('page-login').classList.add('active');
    document.getElementById('app-container').style.display = 'none';
    initLoginForm();
}

function showApp() {
    document.getElementById('page-login').classList.remove('active');
    document.getElementById('app-container').style.display = 'block';
    document.getElementById('usernameSidebar').textContent = authData.currentUser.username;
}

function initLoginForm() {
    const loginForm = document.getElementById('loginForm');
    const loginError = document.getElementById('loginError');
    const rememberMe = document.getElementById('rememberMe');

    // Load remember me
    const savedUsername = localStorage.getItem('rememberUsername');
    if (savedUsername) {
        document.getElementById('username').value = savedUsername;
        rememberMe.checked = true;
    }

    loginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const username = document.getElementById('username').value.trim();
        const password = document.getElementById('password').value;

        // Validasi user
        const user = authData.users.find(u => u.username === username && u.password === password);

        if (user) {
            // Login berhasil
            authData.currentUser = user;
            localStorage.setItem('currentUser', JSON.stringify(user));

            // Simpan remember me
            if (rememberMe.checked) {
                localStorage.setItem('rememberUsername', username);
            } else {
                localStorage.removeItem('rememberUsername');
            }

            // Catat login history
            recordLoginHistory(username, 'success');

            // Tampilkan app
            loginError.style.display = 'none';
            loginForm.reset();
            showApp();
            initApp();
        } else {
            // Login gagal
            loginError.textContent = '❌ Username atau password salah!';
            loginError.style.display = 'block';
            recordLoginHistory(username, 'failed');
        }
    });

    // Logout button
    document.getElementById('logoutBtn').addEventListener('click', logout);
}

function recordLoginHistory(username, status) {
    const now = new Date();
    authData.loginHistory.unshift({
        username: username,
        timestamp: now.toISOString(),
        status: status,
        device: navigator.userAgent.substring(0, 50)
    });

    // Keep only last 100 records
    if (authData.loginHistory.length > 100) {
        authData.loginHistory.pop();
    }
}

function logout() {
    if (confirm('Apakah Anda yakin ingin logout?')) {
        authData.currentUser = null;
        localStorage.removeItem('currentUser');
        showLogin();
        // Clear app state
        appState.sensorData = [];
        ws?.close();
    }
}

// ========== APP INITIALIZATION ==========
function initApp() {
    initTheme();
    initEventListeners();
    loadDataFromStorage();
    initCharts();
    connectWebSocket();
    updateDashboard();

    // Update dashboard setiap 5 detik
    setInterval(updateDashboard, 5000);
}

// ========== THEME MANAGEMENT ==========
function initTheme() {
    if (appState.isDarkMode) {
        document.body.classList.add('dark-mode');
        const themeBtn = document.getElementById('themeToggle');
        if (themeBtn) themeBtn.textContent = '☀️ Light Mode';
    }
}

const themeToggleBtn = document.getElementById('themeToggle');
if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
        appState.isDarkMode = !appState.isDarkMode;
        document.body.classList.toggle('dark-mode');
        localStorage.setItem('darkMode', appState.isDarkMode);
        document.getElementById('themeToggle').textContent = appState.isDarkMode ? '☀️ Light Mode' : '🌙 Dark Mode';
    });
}

// ========== SIDEBAR & NAVIGATION ==========
function initEventListeners() {
    // Toggle sidebar on mobile
    const toggleSidebarBtn = document.getElementById('toggleSidebar');
    if (toggleSidebarBtn) {
        toggleSidebarBtn.addEventListener('click', () => {
            document.getElementById('sidebar').classList.toggle('active');
        });
    }

    // Navigation items
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const page = item.dataset.page;
            switchPage(page);
            document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
            item.classList.add('active');
            document.getElementById('sidebar').classList.remove('active');
        });
    });

    // Settings buttons
    const connectBtn = document.getElementById('connectBtn');
    if (connectBtn) {
        connectBtn.addEventListener('click', () => {
            const wsUrl = document.getElementById('wsUrl').value;
            appState.wsUrl = wsUrl;
            localStorage.setItem('wsUrl', wsUrl);
            connectWebSocket();
            alert('✅ Mencoba terhubung ke: ' + wsUrl);
        });
    }

    const saveSettingsBtn = document.getElementById('saveSettingsBtn');
    if (saveSettingsBtn) {
        saveSettingsBtn.addEventListener('click', () => {
            // Simpan semua threshold
            appState.thresholds.minTemp = parseFloat(document.getElementById('minTempThreshold').value);
            appState.thresholds.maxTemp = parseFloat(document.getElementById('maxTempThreshold').value);
            appState.thresholds.minHumidity = parseFloat(document.getElementById('minHumidityThreshold').value);
            appState.thresholds.maxHumidity = parseFloat(document.getElementById('maxHumidityThreshold').value);
            appState.thresholds.minMQ = parseFloat(document.getElementById('minMQThreshold').value);
            appState.thresholds.maxMQ = parseFloat(document.getElementById('maxMQThreshold').value);
            appState.thresholds.minWater = parseFloat(document.getElementById('minWaterThreshold').value);
            appState.thresholds.maxWater = parseFloat(document.getElementById('maxWaterThreshold').value);
            appState.thresholds.maxEarthquake = parseFloat(document.getElementById('maxEarthquakeThreshold').value);
            appState.thresholds.maxEarthquakeFreq = parseFloat(document.getElementById('maxEarthquakeFreqThreshold').value);

            // Simpan ke localStorage
            localStorage.setItem('minTempThreshold', appState.thresholds.minTemp);
            localStorage.setItem('maxTempThreshold', appState.thresholds.maxTemp);
            localStorage.setItem('minHumidityThreshold', appState.thresholds.minHumidity);
            localStorage.setItem('maxHumidityThreshold', appState.thresholds.maxHumidity);
            localStorage.setItem('minMQThreshold', appState.thresholds.minMQ);
            localStorage.setItem('maxMQThreshold', appState.thresholds.maxMQ);
            localStorage.setItem('minWaterThreshold', appState.thresholds.minWater);
            localStorage.setItem('maxWaterThreshold', appState.thresholds.maxWater);
            localStorage.setItem('maxEarthquakeThreshold', appState.thresholds.maxEarthquake);
            localStorage.setItem('maxEarthquakeFreqThreshold', appState.thresholds.maxEarthquakeFreq);

            alert('✅ Pengaturan berhasil disimpan!');
        });
    }

    // History buttons
    const exportBtn = document.getElementById('exportBtn');
    if (exportBtn) exportBtn.addEventListener('click', exportToCSV);

    const clearBtn = document.getElementById('clearBtn');
    if (clearBtn) {
        clearBtn.addEventListener('click', () => {
            if (confirm('Apakah Anda yakin ingin menghapus semua data?')) {
                appState.sensorData = [];
                localStorage.removeItem('sensorData');
                updateHistoryTable();
                updateCharts();
            }
        });
    }
}

function switchPage(page) {
    appState.currentPage = page;
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const targetPage = document.getElementById(`page-${page}`);
    if (targetPage) {
        targetPage.classList.add('active');
    }
    document.querySelector('.navbar-left h1').textContent = getPageTitle(page);
    
    if (page === 'history') {
        updateHistoryTable();
    } else if (page === 'settings') {
        loadSettingsUI();
    } else if (page === 'users') {
        updateUsersPage();
    }
}

function getPageTitle(page) {
    const titles = {
        dashboard: 'Dashboard',
        monitor: 'Monitor',
        history: 'History',
        settings: 'Pengaturan',
        users: 'Users & Login'
    };
    return titles[page];
}

// ========== WEBSOCKET CONNECTION ==========
function connectWebSocket() {
    try {
        if (ws) ws.close();
        
        ws = new WebSocket(appState.wsUrl);

        ws.onopen = () => {
            console.log('WebSocket connected');
            updateConnectionStatus(true);
        };

        ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                receiveSensorData(data);
            } catch (e) {
                console.error('Error parsing WebSocket data:', e);
            }
        };

        ws.onerror = (error) => {
            console.error('WebSocket error:', error);
            updateConnectionStatus(false);
        };

        ws.onclose = () => {
            console.log('WebSocket disconnected');
            updateConnectionStatus(false);
            // Reconnect setelah 5 detik
            setTimeout(connectWebSocket, 5000);
        };
    } catch (e) {
        console.error('WebSocket connection failed:', e);
        updateConnectionStatus(false);
    }
}

function updateConnectionStatus(connected) {
    appState.wsConnected = connected;
    const statusDot = document.querySelector('.status-dot');
    const statusText = document.querySelector('.status-text');
    
    if (statusDot && statusText) {
        if (connected) {
            statusDot.classList.remove('disconnected');
            statusDot.classList.add('connected');
            statusText.textContent = 'Connected';
            const connInfo = document.getElementById('connectionInfo');
            if (connInfo) connInfo.textContent = 'Online';
        } else {
            statusDot.classList.remove('connected');
            statusDot.classList.add('disconnected');
            statusText.textContent = 'Disconnected';
            const connInfo = document.getElementById('connectionInfo');
            if (connInfo) connInfo.textContent = 'Offline';
        }
    }
}

// ========== SENSOR DATA HANDLING ==========
function receiveSensorData(data) {
    const { temperature, humidity, mq, water, earthquake, earthquakeIntensity, security } = data;
    
    if (temperature !== undefined) appState.currentTemp = temperature;
    if (humidity !== undefined) appState.currentHumidity = humidity;
    if (mq !== undefined) appState.currentMQ = mq;
    if (water !== undefined) appState.currentWater = water;
    if (earthquake !== undefined) appState.currentEarthquake = earthquake;
    if (earthquakeIntensity !== undefined) appState.currentEarthquakeIntensity = earthquakeIntensity;
    if (security !== undefined) appState.currentSecurity = security;

    const timestamp = new Date();
    appState.sensorData.push({
        timestamp: timestamp.toISOString(),
        temperature: appState.currentTemp,
        humidity: appState.currentHumidity,
        mq: appState.currentMQ,
        water: appState.currentWater,
        earthquake: appState.currentEarthquake,
        earthquakeIntensity: appState.currentEarthquakeIntensity,
        security: appState.currentSecurity,
    });

    // Keep only last 24 hours of data
    const cutoff = new Date(timestamp.getTime() - 24 * 60 * 60 * 1000);
    appState.sensorData = appState.sensorData.filter(d => new Date(d.timestamp) > cutoff);

    saveDataToStorage();
    updateDashboard();
}

// Simulasi data sensor - untuk testing tanpa device fisik
function sendTestData() {
    if (appState.wsConnected) {
        const temp = 20 + Math.random() * 15;
        const humidity = 40 + Math.random() * 40;
        const mq = 50 + Math.random() * 250;
        const water = 40 + Math.random() * 80;
        const earthquake = Math.random() * 2;
        const earthquakeIntensity = Math.random() * 3;
        const security = ['safe', 'warning', 'danger'][Math.floor(Math.random() * 3)];
        
        receiveSensorData({
            temperature: parseFloat(temp.toFixed(1)),
            humidity: parseFloat(humidity.toFixed(1)),
            mq: parseFloat(mq.toFixed(1)),
            water: parseFloat(water.toFixed(1)),
            earthquake: parseFloat(earthquake.toFixed(2)),
            earthquakeIntensity: parseFloat(earthquakeIntensity.toFixed(2)),
            security: security
        });
    }
}

// Jalankan simulasi data setiap 5 detik
setInterval(sendTestData, 5000);

// ========== STORAGE MANAGEMENT ==========
function saveDataToStorage() {
    localStorage.setItem('sensorData', JSON.stringify(appState.sensorData));
}

function loadDataFromStorage() {
    const stored = localStorage.getItem('sensorData');
    if (stored) {
        try {
            appState.sensorData = JSON.parse(stored);
        } catch (e) {
            console.error('Error loading data from storage:', e);
        }
    }
}

// ========== DASHBOARD UPDATE ==========
function updateDashboard() {
    // Update temperature
    if (appState.currentTemp !== null) {
        const tempValue = document.getElementById('tempValue');
        if (tempValue) tempValue.textContent = appState.currentTemp.toFixed(1);
        const monitorTemp = document.getElementById('monitorTemp');
        if (monitorTemp) monitorTemp.textContent = appState.currentTemp.toFixed(1) + '°C';
        updateTempStatus();
    }

    // Update humidity
    if (appState.currentHumidity !== null) {
        const humidityValue = document.getElementById('humidityValue');
        if (humidityValue) humidityValue.textContent = appState.currentHumidity.toFixed(1);
        const monitorHumidity = document.getElementById('monitorHumidity');
        if (monitorHumidity) monitorHumidity.textContent = appState.currentHumidity.toFixed(1) + '%';
        updateHumidityStatus();
    }

    // Update MQ Gas
    if (appState.currentMQ !== null) {
        const mqValue = document.getElementById('mqValue');
        if (mqValue) mqValue.textContent = appState.currentMQ.toFixed(1);
        const monitorMQ = document.getElementById('monitorMQ');
        if (monitorMQ) monitorMQ.textContent = appState.currentMQ.toFixed(1) + 'ppm';
        const mqTime = document.getElementById('mqTime');
        if (mqTime) mqTime.textContent = new Date().toLocaleTimeString('id-ID');
        updateMQStatus();
    }

    // Update Water Level
    if (appState.currentWater !== null) {
        updateWaterLevelStats();
    }

    // Update Earthquake
    if (appState.currentEarthquake !== null) {
        updateEarthquakeStats();
    }

    // Update Security Status
    updateSecurityStatus();

    // Update timestamps
    const now = new Date();
    const tempTime = document.getElementById('tempTime');
    if (tempTime) tempTime.textContent = now.toLocaleTimeString('id-ID');
    const humidityTime = document.getElementById('humidityTime');
    if (humidityTime) humidityTime.textContent = now.toLocaleTimeString('id-ID');
    const securityTime = document.getElementById('securityTime');
    if (securityTime) securityTime.textContent = now.toLocaleTimeString('id-ID');
    const lastUpdate = document.getElementById('lastUpdate');
    if (lastUpdate) lastUpdate.textContent = now.toLocaleTimeString('id-ID');

    // Update min/max/avg untuk semua sensor
    if (appState.sensorData.length > 0) {
        const temps = appState.sensorData.map(d => d.temperature).filter(t => t !== null);
        const humidities = appState.sensorData.map(d => d.humidity).filter(h => h !== null);
        const mqs = appState.sensorData.map(d => d.mq).filter(m => m !== null);
        const waters = appState.sensorData.map(d => d.water).filter(w => w !== null);
        
        if (temps.length > 0) {
            const minTemp = document.getElementById('minTemp');
            const maxTemp = document.getElementById('maxTemp');
            if (minTemp) minTemp.textContent = Math.min(...temps).toFixed(1);
            if (maxTemp) maxTemp.textContent = Math.max(...temps).toFixed(1);
        }
        if (humidities.length > 0) {
            const minHumidity = document.getElementById('minHumidity');
            const maxHumidity = document.getElementById('maxHumidity');
            if (minHumidity) minHumidity.textContent = Math.min(...humidities).toFixed(1);
            if (maxHumidity) maxHumidity.textContent = Math.max(...humidities).toFixed(1);
        }
        if (mqs.length > 0) {
            const minMQ = document.getElementById('minMQ');
            const maxMQ = document.getElementById('maxMQ');
            if (minMQ) minMQ.textContent = Math.min(...mqs).toFixed(1);
            if (maxMQ) maxMQ.textContent = Math.max(...mqs).toFixed(1);
        }
        if (waters.length > 0) {
            const minWater = document.getElementById('minWater');
            const maxWater = document.getElementById('maxWater');
            if (minWater) minWater.textContent = Math.min(...waters).toFixed(1);
            if (maxWater) maxWater.textContent = Math.max(...waters).toFixed(1);
        }
        
        const totalData = document.getElementById('totalData');
        const storageSize = document.getElementById('storageSize');
        if (totalData) totalData.textContent = appState.sensorData.length;
        if (storageSize) storageSize.textContent = appState.sensorData.length;
    }

    updateCharts();
    checkAlerts();
}

// ========== WATER LEVEL STATISTICS ==========
function updateWaterLevelStats() {
    const waterCurrent = document.getElementById('waterCurrent');
    if (waterCurrent) waterCurrent.textContent = appState.currentWater.toFixed(1);
    const monitorWater = document.getElementById('monitorWater');
    if (monitorWater) monitorWater.textContent = appState.currentWater.toFixed(1) + 'cm';
    const waterTime = document.getElementById('waterTime');
    if (waterTime) waterTime.textContent = new Date().toLocaleTimeString('id-ID');

    if (appState.sensorData.length > 0) {
        const waters = appState.sensorData.map(d => d.water).filter(w => w !== null);
        if (waters.length > 0) {
            const waterMin = document.getElementById('waterMin');
            const waterMax = document.getElementById('waterMax');
            const waterAvg = document.getElementById('waterAvg');
            if (waterMin) waterMin.textContent = Math.min(...waters).toFixed(1);
            if (waterMax) waterMax.textContent = Math.max(...waters).toFixed(1);
            const avg = waters.reduce((a, b) => a + b, 0) / waters.length;
            if (waterAvg) waterAvg.textContent = avg.toFixed(1);
        }
    }

    updateWaterStatus();
}

// ========== EARTHQUAKE STATISTICS (DIPERBAIKI) ==========
function updateEarthquakeStats() {
    const earthquakeMag = document.getElementById('earthquakeMag');
    if (earthquakeMag) earthquakeMag.textContent = appState.currentEarthquake.toFixed(2);
    
    const monitorEarthquake = document.getElementById('monitorEarthquake');
    if (monitorEarthquake) monitorEarthquake.textContent = appState.currentEarthquake.toFixed(2) + 'SR';
    
    const earthquakeTime = document.getElementById('earthquakeTime');
    if (earthquakeTime) earthquakeTime.textContent = new Date().toLocaleTimeString('id-ID');

    if (appState.sensorData.length > 0) {
        const earthquakes = appState.sensorData.map(d => d.earthquake).filter(e => e !== null);
        const earthquakeIntensities = appState.sensorData.map(d => d.earthquakeIntensity).filter(i => i !== null);
        
        if (earthquakes.length > 0) {
            const freq = earthquakes.filter(e => e > 0.5).length; // Count significant earthquakes
            const earthquakeFreq = document.getElementById('earthquakeFreq');
            if (earthquakeFreq) earthquakeFreq.textContent = freq;
            
            const earthquakeCount = document.getElementById('earthquakeCount');
            if (earthquakeCount) earthquakeCount.textContent = freq;
        }

        if (earthquakeIntensities.length > 0) {
            const intensity = Math.max(...earthquakeIntensities);
            const earthquakeInt = document.getElementById('earthquakeInt');
            if (earthquakeInt) earthquakeInt.textContent = intensity.toFixed(2);
        }
    }

    updateEarthquakeStatus();
}

// ========== STATUS & ALERTS ==========
function updateTempStatus() {
    const temp = appState.currentTemp;
    const status = document.getElementById('tempStatus');
    if (!status) return;
    
    if (temp < appState.thresholds.minTemp || temp > appState.thresholds.maxTemp) {
        status.className = 'status-badge danger';
        status.textContent = 'Bahaya';
    } else if (temp < appState.thresholds.minTemp + 2 || temp > appState.thresholds.maxTemp - 2) {
        status.className = 'status-badge warning';
        status.textContent = 'Peringatan';
    } else {
        status.className = 'status-badge normal';
        status.textContent = 'Normal';
    }
}

function updateHumidityStatus() {
    const humidity = appState.currentHumidity;
    const status = document.getElementById('humidityStatus');
    if (!status) return;
    
    if (humidity < appState.thresholds.minHumidity || humidity > appState.thresholds.maxHumidity) {
        status.className = 'status-badge danger';
        status.textContent = 'Bahaya';
    } else if (humidity < appState.thresholds.minHumidity + 5 || humidity > appState.thresholds.maxHumidity - 5) {
        status.className = 'status-badge warning';
        status.textContent = 'Peringatan';
    } else {
        status.className = 'status-badge normal';
        status.textContent = 'Normal';
    }
}

function updateMQStatus() {
    const mq = appState.currentMQ;
    const status = document.getElementById('mqStatus');
    if (!status) return;
    
    if (mq < appState.thresholds.minMQ || mq > appState.thresholds.maxMQ) {
        status.className = 'status-badge danger';
        status.textContent = 'Bahaya';
    } else if (mq > appState.thresholds.maxMQ * 0.8) {
        status.className = 'status-badge warning';
        status.textContent = 'Peringatan';
    } else {
        status.className = 'status-badge normal';
        status.textContent = 'Normal';
    }
}

function updateWaterStatus() {
    const water = appState.currentWater;
    const status = document.getElementById('waterStatus');
    if (!status) return;
    
    if (water < appState.thresholds.minWater || water > appState.thresholds.maxWater) {
        status.className = 'status-badge danger';
        status.textContent = 'Bahaya';
    } else if (water < appState.thresholds.minWater + 10 || water > appState.thresholds.maxWater - 10) {
        status.className = 'status-badge warning';
        status.textContent = 'Peringatan';
    } else {
        status.className = 'status-badge normal';
        status.textContent = 'Normal';
    }
}

function updateEarthquakeStatus() {
    const magnitude = appState.currentEarthquake;
    const status = document.getElementById('earthquakeStatus');
    if (!status) return;
    
    if (magnitude > appState.thresholds.maxEarthquake) {
        status.className = 'status-badge danger';
        status.textContent = 'Bahaya';
    } else if (magnitude > appState.thresholds.maxEarthquake * 0.7) {
        status.className = 'status-badge warning';
        status.textContent = 'Peringatan';
    } else {
        status.className = 'status-badge normal';
        status.textContent = 'Normal';
    }
}

function updateSecurityStatus() {
    const status = document.getElementById('securityStatus');
    const monitorSecurity = document.getElementById('monitorSecurity');
    if (!status) return;
    
    const securityLabels = {
        safe: 'AMAN ✓',
        warning: 'PERINGATAN ⚠',
        danger: 'BAHAYA 🚨'
    };

    const currentSec = appState.currentSecurity || 'safe';
    
    // Update banner
    status.innerHTML = `<span class="security-badge ${currentSec}">${securityLabels[currentSec]}</span>`;
    
    // Update monitor page
    if (monitorSecurity) monitorSecurity.textContent = securityLabels[currentSec];
}

function checkAlerts() {
    const alerts = [];
    const temp = appState.currentTemp;
    const humidity = appState.currentHumidity;
    const mq = appState.currentMQ;
    const water = appState.currentWater;
    const earthquake = appState.currentEarthquake;

    if (temp && (temp < appState.thresholds.minTemp || temp > appState.thresholds.maxTemp)) {
        alerts.push(`🌡️ Suhu luar batas: ${temp.toFixed(1)}°C`);
    }
    if (humidity && (humidity < appState.thresholds.minHumidity || humidity > appState.thresholds.maxHumidity)) {
        alerts.push(`💧 Kelembapan luar batas: ${humidity.toFixed(1)}%`);
    }
    if (mq && (mq < appState.thresholds.minMQ || mq > appState.thresholds.maxMQ)) {
        alerts.push(`💨 Gas luar batas: ${mq.toFixed(1)}ppm`);
    }
    if (water && (water < appState.thresholds.minWater || water > appState.thresholds.maxWater)) {
        alerts.push(`💧 Level air luar batas: ${water.toFixed(1)}cm`);
    }
    if (earthquake && earthquake > appState.thresholds.maxEarthquake) {
        alerts.push(`📍 Gempa terdeteksi: ${earthquake.toFixed(2)}SR`);
    }
    if (appState.currentSecurity === 'danger') {
        alerts.push(`🚨 Status keamanan BAHAYA!`);
    }

    const alertSection = document.getElementById('alertSection');
    const alertList = document.getElementById('alertList');

    if (alertSection && alertList) {
        if (alerts.length > 0) {
            alertList.innerHTML = alerts.map(alert => `<div class="alert-item">${alert}</div>`).join('');
            alertSection.style.display = 'block';
        } else {
            alertSection.style.display = 'none';
        }
    }
}

// ========== CHARTS ==========
function initCharts() {
    // Temperature gauge
    const tempCtx = document.getElementById('tempChart');
    if (tempCtx) {
        tempChart = new Chart(tempCtx.getContext('2d'), {
            type: 'doughnut',
            data: {
                datasets: [{
                    data: [appState.currentTemp || 0, 50 - (appState.currentTemp || 0)],
                    backgroundColor: ['#FF5722', '#E0E0E0'],
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                circumference: 180,
                rotation: 270
            }
        });
    }

    // Humidity gauge
    const humidityCtx = document.getElementById('humidityChart');
    if (humidityCtx) {
        humidityChart = new Chart(humidityCtx.getContext('2d'), {
            type: 'doughnut',
            data: {
                datasets: [{
                    data: [appState.currentHumidity || 0, 100 - (appState.currentHumidity || 0)],
                    backgroundColor: ['#00BCD4', '#E0E0E0'],
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                circumference: 180,
                rotation: 270
            }
        });
    }

    // MQ Gas gauge
    const mqCtx = document.getElementById('mqChart');
    if (mqCtx) {
        mqChart = new Chart(mqCtx.getContext('2d'), {
            type: 'doughnut',
            data: {
                datasets: [{
                    data: [appState.currentMQ || 0, 500 - (appState.currentMQ || 0)],
                    backgroundColor: ['#9C27B0', '#E0E0E0'],
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                circumference: 180,
                rotation: 270
            }
        });
    }

    // History chart
    const historyCtx = document.getElementById('historyChart');
    if (historyCtx) {
        historyChart = new Chart(historyCtx.getContext('2d'), {
            type: 'line',
            data: {
                labels: [],
                datasets: [
                    {
                        label: 'Suhu (°C)',
                        data: [],
                        borderColor: '#FF5722',
                        backgroundColor: 'rgba(255, 87, 34, 0.1)',
                        tension: 0.4,
                        fill: true,
                        yAxisID: 'y'
                    },
                    {
                        label: 'Kelembapan (%)',
                        data: [],
                        borderColor: '#00BCD4',
                        backgroundColor: 'rgba(0, 188, 212, 0.1)',
                        tension: 0.4,
                        fill: true,
                        yAxisID: 'y1'
                    },
                    {
                        label: 'Gas (ppm)',
                        data: [],
                        borderColor: '#9C27B0',
                        backgroundColor: 'rgba(156, 39, 176, 0.1)',
                        tension: 0.4,
                        fill: false,
                        yAxisID: 'y2'
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                    mode: 'index',
                    intersect: false
                },
                plugins: {
                    legend: {
                        display: true,
                        position: 'top'
                    }
                },
                scales: {
                    y: {
                        type: 'linear',
                        display: true,
                        position: 'left',
                        title: {
                            display: true,
                            text: 'Suhu (°C)'
                        }
                    },
                    y1: {
                        type: 'linear',
                        display: true,
                        position: 'right',
                        title: {
                            display: true,
                            text: 'Kelembapan (%)'
                        },
                        grid: {
                            drawOnChartArea: false
                        }
                    },
                    y2: {
                        type: 'linear',
                        display: false,
                        position: 'right'
                    }
                }
            }
        });
    }
}

function updateCharts() {
    if (appState.sensorData.length === 0) return;

    // Update temperature gauge
    if (tempChart) {
        tempChart.data.datasets[0].data = [appState.currentTemp || 0, 50 - (appState.currentTemp || 0)];
        tempChart.update();
    }

    // Update humidity gauge
    if (humidityChart) {
        humidityChart.data.datasets[0].data = [appState.currentHumidity || 0, 100 - (appState.currentHumidity || 0)];
        humidityChart.update();
    }

    // Update MQ gauge
    if (mqChart) {
        mqChart.data.datasets[0].data = [appState.currentMQ || 0, 500 - (appState.currentMQ || 0)];
        mqChart.update();
    }

    // Update history chart
    if (historyChart) {
        const labels = appState.sensorData.map(d => {
            const date = new Date(d.timestamp);
            return date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        });

        const temps = appState.sensorData.map(d => d.temperature);
        const humidities = appState.sensorData.map(d => d.humidity);
        const mqs = appState.sensorData.map(d => d.mq);

        historyChart.data.labels = labels;
        historyChart.data.datasets[0].data = temps;
        historyChart.data.datasets[1].data = humidities;
        historyChart.data.datasets[2].data = mqs;
        historyChart.update();
    }
}

// ========== HISTORY TABLE ==========
function updateHistoryTable() {
    const tbody = document.getElementById('historyTable');
    if (!tbody) return;
    
    if (appState.sensorData.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align: center; color: #999;">Tidak ada data</td></tr>';
        return;
    }

    const rows = appState.sensorData.slice().reverse().map(data => {
        const date = new Date(data.timestamp);
        const status = getDataStatus(data.temperature, data.humidity, data.mq, data.water, data.earthquake);
        return `
            <tr>
                <td>${date.toLocaleString('id-ID')}</td>
                <td>${data.temperature ? data.temperature.toFixed(1) : '--'}</td>
                <td>${data.humidity ? data.humidity.toFixed(1) : '--'}</td>
                <td>${data.mq ? data.mq.toFixed(1) : '--'}</td>
                <td>${data.water ? data.water.toFixed(1) : '--'}</td>
                <td>${data.earthquake ? data.earthquake.toFixed(2) : '--'}</td>
                <td>${data.security || '--'}</td>
                <td><span class="status-badge ${status}">${status === 'danger' ? 'Bahaya' : status === 'warning' ? 'Peringatan' : 'Normal'}</span></td>
            </tr>
        `;
    }).join('');

    tbody.innerHTML = rows;
}

function getDataStatus(temp, humidity, mq, water, earthquake) {
    if ((temp && (temp < appState.thresholds.minTemp || temp > appState.thresholds.maxTemp)) ||
        (humidity && (humidity < appState.thresholds.minHumidity || humidity > appState.thresholds.maxHumidity)) ||
        (mq && (mq < appState.thresholds.minMQ || mq > appState.thresholds.maxMQ)) ||
        (water && (water < appState.thresholds.minWater || water > appState.thresholds.maxWater)) ||
        (earthquake && earthquake > appState.thresholds.maxEarthquake)) {
        return 'danger';
    }
    if ((temp && (temp < appState.thresholds.minTemp + 2 || temp > appState.thresholds.maxTemp - 2)) ||
        (humidity && (humidity < appState.thresholds.minHumidity + 5 || humidity > appState.thresholds.maxHumidity - 5)) ||
        (mq && mq > appState.thresholds.maxMQ * 0.8) ||
        (water && (water < appState.thresholds.minWater + 10 || water > appState.thresholds.maxWater - 10)) ||
        (earthquake && earthquake > appState.thresholds.maxEarthquake * 0.7)) {
        return 'warning';
    }
    return 'normal';
}

// ========== USERS PAGE ==========
function updateUsersPage() {
    updateUsersTable();
    updateLoginHistoryTable();
}

function updateUsersTable() {
    const tbody = document.getElementById('usersTable');
    if (!tbody) return;

    if (authData.users.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #999;">Tidak ada user</td></tr>';
        return;
    }

    const rows = authData.users.map((user, index) => `
        <tr>
            <td>${index + 1}</td>
            <td><strong>${user.username}</strong></td>
            <td>${user.email}</td>
            <td>${user.createdAt}</td>
            <td><span class="status-badge normal">Active</span></td>
        </tr>
    `).join('');

    tbody.innerHTML = rows;
}

function updateLoginHistoryTable() {
    const tbody = document.getElementById('loginHistoryTable');
    if (!tbody) return;

    if (authData.loginHistory.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #999;">Tidak ada history</td></tr>';
        return;
    }

    const rows = authData.loginHistory.slice(0, 50).map((log, index) => {
        const date = new Date(log.timestamp);
        const statusBadge = log.status === 'success' 
            ? '<span class="status-badge normal">Berhasil</span>'
            : '<span class="status-badge danger">Gagal</span>';
        
        return `
            <tr>
                <td>${index + 1}</td>
                <td><strong>${log.username}</strong></td>
                <td>${date.toLocaleString('id-ID')}</td>
                <td>${statusBadge}</td>
                <td><small>${log.device}</small></td>
            </tr>
        `;
    }).join('');

    tbody.innerHTML = rows;
}

// ========== EXPORT ==========
function exportToCSV() {
    if (appState.sensorData.length === 0) {
        alert('Tidak ada data untuk diekspor');
        return;
    }

    let csv = 'Waktu,Suhu (°C),Kelembapan (%),Gas (ppm),Air (cm),Gempa (SR),Intensitas,Keamanan,Status\n';
    
    appState.sensorData.forEach(data => {
        const date = new Date(data.timestamp);
        const status = getDataStatus(data.temperature, data.humidity, data.mq, data.water, data.earthquake);
        csv += `${date.toLocaleString('id-ID')},${data.temperature ? data.temperature.toFixed(1) : '--'},${data.humidity ? data.humidity.toFixed(1) : '--'},${data.mq ? data.mq.toFixed(1) : '--'},${data.water ? data.water.toFixed(1) : '--'},${data.earthquake ? data.earthquake.toFixed(2) : '--'},${data.earthquakeIntensity ? data.earthquakeIntensity.toFixed(2) : '--'},${data.security || '--'},${status}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    link.setAttribute('href', url);
    link.setAttribute('download', `SENTRA_Data_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// ========== SETTINGS UI ==========
function loadSettingsUI() {
    const minTempThreshold = document.getElementById('minTempThreshold');
    const maxTempThreshold = document.getElementById('maxTempThreshold');
    const minHumidityThreshold = document.getElementById('minHumidityThreshold');
    const maxHumidityThreshold = document.getElementById('maxHumidityThreshold');
    const minMQThreshold = document.getElementById('minMQThreshold');
    const maxMQThreshold = document.getElementById('maxMQThreshold');
    const minWaterThreshold = document.getElementById('minWaterThreshold');
    const maxWaterThreshold = document.getElementById('maxWaterThreshold');
    const maxEarthquakeThreshold = document.getElementById('maxEarthquakeThreshold');
    const maxEarthquakeFreqThreshold = document.getElementById('maxEarthquakeFreqThreshold');
    const wsUrl = document.getElementById('wsUrl');

    if (minTempThreshold) minTempThreshold.value = appState.thresholds.minTemp;
    if (maxTempThreshold) maxTempThreshold.value = appState.thresholds.maxTemp;
    if (minHumidityThreshold) minHumidityThreshold.value = appState.thresholds.minHumidity;
    if (maxHumidityThreshold) maxHumidityThreshold.value = appState.thresholds.maxHumidity;
    if (minMQThreshold) minMQThreshold.value = appState.thresholds.minMQ;
    if (maxMQThreshold) maxMQThreshold.value = appState.thresholds.maxMQ;
    if (minWaterThreshold) minWaterThreshold.value = appState.thresholds.minWater;
    if (maxWaterThreshold) maxWaterThreshold.value = appState.thresholds.maxWater;
    if (maxEarthquakeThreshold) maxEarthquakeThreshold.value = appState.thresholds.maxEarthquake;
    if (maxEarthquakeFreqThreshold) maxEarthquakeFreqThreshold.value = appState.thresholds.maxEarthquakeFreq;
    if (wsUrl) wsUrl.value = appState.wsUrl;
}
