/**
 * Processo principal do app de desktop (Electron).
 *
 * Segurança (segue o checklist oficial do Electron):
 *  - a página roda isolada: sem Node.js, com contextIsolation e sandbox;
 *  - os arquivos são servidos por um protocolo próprio (app://pranch), não por file://,
 *    com bloqueio de caminhos fora da pasta do app;
 *  - nenhuma requisição de rede sai do app (http, https e websockets são cancelados);
 *  - câmera, microfone, localização, notificações etc. são sempre negados;
 *  - navegação e novas janelas são bloqueadas (o app não tem links externos);
 *  - <webview> é proibido.
 */
const { app, BrowserWindow, protocol, net, session } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const DIST = path.join(__dirname, '..', 'dist');
const ORIGIN = 'app://pranch';

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);
// Sandbox em todos os processos. A única exceção é quem abre o app explicitamente com
// --no-sandbox (necessário só para rodar como root, em contêineres de teste).
if (!app.commandLine.hasSwitch('no-sandbox')) app.enableSandbox();

// Uma janela só: duas instâncias escrevendo no mesmo armazenamento poderiam se atrapalhar.
const primary = app.requestSingleInstanceLock();
if (!primary) app.quit();

// Testes automatizados usam uma pasta de dados própria, para nunca tocar nas suas pranchas.
if (!app.isPackaged && process.env.PRANCH_USER_DATA) app.setPath('userData', process.env.PRANCH_USER_DATA);

let win = null;

function serveApp(request) {
  const url = new URL(request.url);
  if (url.host !== 'pranch') return new Response('Not found', { status: 404 });
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { return new Response('Bad request', { status: 400 }); }
  if (rel.includes('\0')) return new Response('Bad request', { status: 400 });
  if (rel === '/' || rel === '') rel = '/index.html';
  const full = path.normalize(path.join(DIST, rel));
  if (full !== DIST && !full.startsWith(DIST + path.sep)) return new Response('Forbidden', { status: 403 });
  return net.fetch(pathToFileURL(full).toString());
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 720,
    minHeight: 520,
    title: 'Pranch',
    backgroundColor: '#E7E6E0',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(ORIGIN + '/')) event.preventDefault();
  });

  win.loadURL(ORIGIN + '/index.html');
}

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
});

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', event => event.preventDefault());
});

app.whenReady().then(() => {
  if (!primary) return; // segunda instância: já está encerrando
  protocol.handle('app', serveApp);

  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_details, callback) => {
    callback({ cancel: true });
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
