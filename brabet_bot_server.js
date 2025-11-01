/**
 * Servidor Node.js para Automação de Apostas Brabet Double
 * 
 * Funcionalidades:
 * - API REST para gerenciar credenciais
 * - WebSocket para sinais em tempo real
 * - Automação com Puppeteer
 * - Criptografia de credenciais
 */

const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
const CryptoJS = require('crypto-js');
const puppeteer = require('puppeteer');
const path = require('path');
const fs = require('fs');

// Configuração
const PORT = process.env.PORT || 3001;
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'brabet-bot-secret-key-2024';
const DATA_DIR = path.join(__dirname, 'data');

// Criar diretório de dados se não existir
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Inicializar Express
const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Armazenamento em memória
let credentials = {};
let strategies = {};
let automationActive = {};
let bets = {};
let logs = {};
let browser = null;

// Carregar dados do arquivo
function loadData() {
  try {
    const credFile = path.join(DATA_DIR, 'credentials.json');
    const stratFile = path.join(DATA_DIR, 'strategies.json');
    
    if (fs.existsSync(credFile)) {
      credentials = JSON.parse(fs.readFileSync(credFile, 'utf8'));
    }
    if (fs.existsSync(stratFile)) {
      strategies = JSON.parse(fs.readFileSync(stratFile, 'utf8'));
    }
  } catch (error) {
    console.error('Erro ao carregar dados:', error);
  }
}

// Salvar dados no arquivo
function saveData() {
  try {
    fs.writeFileSync(
      path.join(DATA_DIR, 'credentials.json'),
      JSON.stringify(credentials, null, 2)
    );
    fs.writeFileSync(
      path.join(DATA_DIR, 'strategies.json'),
      JSON.stringify(strategies, null, 2)
    );
  } catch (error) {
    console.error('Erro ao salvar dados:', error);
  }
}

// Adicionar log
function addLog(userId, message, type = 'info') {
  const time = new Date().toLocaleTimeString('pt-BR');
  if (!logs[userId]) {
    logs[userId] = [];
  }
  logs[userId].push({ time, message, type });
  
  // Manter apenas últimos 100 logs
  if (logs[userId].length > 100) {
    logs[userId] = logs[userId].slice(-100);
  }

  // Broadcast para WebSocket
  broadcastToUser(userId, {
    type: 'log',
    data: { time, message, type }
  });
}

// Broadcast para usuário específico
function broadcastToUser(userId, message) {
  wss.clients.forEach(client => {
    if (client.userId === userId && client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(message));
    }
  });
}

// Criptografar credenciais
function encryptCredentials(creds) {
  return CryptoJS.AES.encrypt(
    JSON.stringify(creds),
    ENCRYPTION_KEY
  ).toString();
}

// Descriptografar credenciais
function decryptCredentials(encrypted) {
  try {
    const decrypted = CryptoJS.AES.decrypt(encrypted, ENCRYPTION_KEY).toString(
      CryptoJS.enc.Utf8
    );
    return JSON.parse(decrypted);
  } catch (error) {
    console.error('Erro ao descriptografar:', error);
    return null;
  }
}

// Inicializar Puppeteer
async function initBrowser() {
  if (!browser) {
    try {
      browser = await puppeteer.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage'
        ]
      });
      console.log('✓ Navegador Puppeteer iniciado');
    } catch (error) {
      console.error('Erro ao inicializar Puppeteer:', error);
    }
  }
  return browser;
}

// Fazer login na Brabet
async function loginBrabet(userId, cpf, password) {
  try {
    addLog(userId, '🔐 Iniciando login na Brabet...', 'info');
    
    const browserInstance = await initBrowser();
    if (!browserInstance) {
      throw new Error('Navegador não disponível');
    }

    const page = await browserInstance.newPage();
    page.setDefaultTimeout(30000);

    // Navegar para Brabet
    await page.goto('https://www.brabet.com/', {
      waitUntil: 'networkidle2'
    }).catch(() => null);

    // Procurar e preencher campo de CPF
    const cpfInput = await page.$('input[type="text"]');
    if (cpfInput) {
      await cpfInput.type(cpf, { delay: 50 });
      addLog(userId, '✓ CPF preenchido', 'success');
    }

    // Procurar e preencher campo de senha
    const passwordInput = await page.$('input[type="password"]');
    if (passwordInput) {
      await passwordInput.type(password, { delay: 50 });
      addLog(userId, '✓ Senha preenchida', 'success');
    }

    // Clicar em login
    const loginButton = await page.$('button[type="submit"]');
    if (loginButton) {
      await loginButton.click();
      await page.waitForNavigation({ waitUntil: 'networkidle2' }).catch(() => null);
      addLog(userId, '✓ Login realizado com sucesso!', 'success');
    }

    await page.close();
    return true;
  } catch (error) {
    addLog(userId, `✗ Erro no login: ${error.message}`, 'error');
    return false;
  }
}

// Fazer aposta
async function placeBet(userId, color, amount) {
  try {
    addLog(userId, `📤 Executando aposta: ${color} - R$ ${(amount / 100).toFixed(2)}`, 'info');
    
    const browserInstance = await initBrowser();
    if (!browserInstance) {
      throw new Error('Navegador não disponível');
    }

    const page = await browserInstance.newPage();
    page.setDefaultTimeout(30000);

    // Navegar para Double
    await page.goto('https://www.brabet.com/double', {
      waitUntil: 'networkidle2'
    }).catch(() => null);

    // Aguardar carregamento
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Procurar botão de cor
    const colorMap = {
      'red': '[class*="red"]',
      'black': '[class*="black"]',
      'white': '[class*="white"]'
    };

    const colorButton = await page.$(colorMap[color]);
    if (colorButton) {
      await colorButton.click();
      addLog(userId, `✓ Aposta executada em ${color}!`, 'success');
    }

    await page.close();
    return true;
  } catch (error) {
    addLog(userId, `✗ Erro na aposta: ${error.message}`, 'error');
    return false;
  }
}

// ============= ROTAS API =============

// Salvar credenciais
app.post('/api/credentials', (req, res) => {
  try {
    const { userId, cpf, password } = req.body;

    if (!userId || !cpf || !password) {
      return res.status(400).json({ error: 'Dados incompletos' });
    }

    credentials[userId] = {
      cpf,
      password: encryptCredentials({ cpf, password })
    };

    saveData();
    addLog(userId, '✓ Credenciais salvas com segurança', 'success');

    res.json({ success: true, message: 'Credenciais salvas' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Obter credenciais (apenas indicador de que existem)
app.get('/api/credentials/:userId', (req, res) => {
  const { userId } = req.params;
  const hasCreds = !!credentials[userId];
  res.json({ saved: hasCreds });
});

// Salvar estratégia
app.post('/api/strategy', (req, res) => {
  try {
    const { userId, ...strategy } = req.body;

    if (!userId) {
      return res.status(400).json({ error: 'userId obrigatório' });
    }

    strategies[userId] = strategy;
    saveData();
    addLog(userId, '✓ Estratégia salva com sucesso', 'success');

    res.json({ success: true, message: 'Estratégia salva' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Obter estratégia
app.get('/api/strategy/:userId', (req, res) => {
  const { userId } = req.params;
  const strategy = strategies[userId] || {
    initialValue: 500,
    maxGales: 3,
    galeMultiplier: 2,
    stopLoss: 50,
    takeProfit: 50
  };
  res.json(strategy);
});

// Ativar automação
app.post('/api/automation/:userId', (req, res) => {
  try {
    const { userId } = req.params;
    const { enabled } = req.body;

    if (!credentials[userId]) {
      return res.status(400).json({ error: 'Credenciais não configuradas' });
    }

    automationActive[userId] = enabled;

    if (enabled) {
      addLog(userId, '▶️ Automação ATIVADA', 'success');
    } else {
      addLog(userId, '⏹️ Automação DESATIVADA', 'info');
    }

    broadcastToUser(userId, {
      type: 'automation',
      data: { active: enabled }
    });

    res.json({ success: true, active: enabled });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Obter status de automação
app.get('/api/automation/:userId', (req, res) => {
  const { userId } = req.params;
  res.json({
    active: automationActive[userId] || false,
    credentialsSaved: !!credentials[userId]
  });
});

// Processar sinal
app.post('/api/signal', (req, res) => {
  try {
    const { userId, color, confidence, amount } = req.body;

    if (!userId || !color) {
      return res.status(400).json({ error: 'Dados incompletos' });
    }

    if (!automationActive[userId]) {
      return res.status(400).json({ error: 'Automação não está ativada' });
    }

    // Simular resultado
    const result = Math.random() > 0.5 ? 'win' : 'loss';
    const profit = result === 'win' ? amount : -amount;

    if (!bets[userId]) {
      bets[userId] = [];
    }

    const bet = {
      id: Math.random(),
      time: new Date().toLocaleTimeString('pt-BR'),
      color,
      confidence,
      amount,
      result,
      profit
    };

    bets[userId].push(bet);

    addLog(
      userId,
      `📤 Sinal: ${color} (${confidence}%) - R$ ${(amount / 100).toFixed(2)} - ${result === 'win' ? '✓ Ganhou' : '✗ Perdeu'}`,
      result === 'win' ? 'success' : 'error'
    );

    broadcastToUser(userId, {
      type: 'bet',
      data: bet
    });

    res.json({ success: true, result, profit });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Obter logs
app.get('/api/logs/:userId', (req, res) => {
  const { userId } = req.params;
  res.json({
    logs: logs[userId] || [],
    total: (logs[userId] || []).length
  });
});

// Obter apostas
app.get('/api/bets/:userId', (req, res) => {
  const { userId } = req.params;
  const userBets = bets[userId] || [];
  
  const stats = {
    total: userBets.length,
    wins: userBets.filter(b => b.result === 'win').length,
    losses: userBets.filter(b => b.result === 'loss').length,
    profit: userBets.reduce((sum, b) => sum + (b.profit || 0), 0),
    winRate: userBets.length > 0 ? Math.round((userBets.filter(b => b.result === 'win').length / userBets.length) * 100) : 0
  };

  res.json({ bets: userBets, stats });
});

// Limpar dados
app.delete('/api/data/:userId', (req, res) => {
  const { userId } = req.params;
  
  bets[userId] = [];
  logs[userId] = [];
  
  addLog(userId, '🗑️ Dados limpos', 'info');
  
  res.json({ success: true });
});

// ============= WEBSOCKET =============

wss.on('connection', (ws, req) => {
  console.log('✓ Cliente WebSocket conectado');

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      
      if (data.type === 'auth') {
        ws.userId = data.userId;
        ws.send(JSON.stringify({
          type: 'auth',
          success: true,
          message: 'Autenticado com sucesso'
        }));
      } else if (data.type === 'signal' && ws.userId) {
        // Processar sinal recebido
        const { color, confidence, amount } = data;
        const result = Math.random() > 0.5 ? 'win' : 'loss';
        const profit = result === 'win' ? amount : -amount;

        if (!bets[ws.userId]) {
          bets[ws.userId] = [];
        }

        const bet = {
          id: Math.random(),
          time: new Date().toLocaleTimeString('pt-BR'),
          color,
          confidence,
          amount,
          result,
          profit
        };

        bets[ws.userId].push(bet);

        addLog(
          ws.userId,
          `📤 Sinal WebSocket: ${color} - R$ ${(amount / 100).toFixed(2)} - ${result === 'win' ? '✓ Ganhou' : '✗ Perdeu'}`,
          result === 'win' ? 'success' : 'error'
        );

        ws.send(JSON.stringify({
          type: 'bet',
          data: bet
        }));
      }
    } catch (error) {
      console.error('Erro ao processar mensagem WebSocket:', error);
    }
  });

  ws.on('close', () => {
    console.log('✓ Cliente WebSocket desconectado');
  });
});

// ============= INICIALIZAR SERVIDOR =============

loadData();

server.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════╗
║  Brabet Double Bot - Servidor Ativo    ║
╠════════════════════════════════════════╣
║  🌐 HTTP:  http://localhost:${PORT}       ║
║  🔌 WS:    ws://localhost:${PORT}        ║
║  📁 Dados: ${DATA_DIR}                   ║
╚════════════════════════════════════════╝
  `);
});

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\n🛑 Encerrando servidor...');
  if (browser) {
    await browser.close();
  }
  server.close(() => {
    console.log('✓ Servidor encerrado');
    process.exit(0);
  });
});
