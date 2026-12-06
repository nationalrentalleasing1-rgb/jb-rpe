'use strict';

const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('node:path');
const { FlashEngine } = require('./flash-engine');

let windowRef;
let engine;
const approvedFirmware = new Set();

function assertWindowSender(event) {
  if (!windowRef || event.sender !== windowRef.webContents) {
    throw new Error('Untrusted IPC sender.');
  }
}

function assertApprovedFirmware(file) {
  if (typeof file !== 'string' || !approvedFirmware.has(path.resolve(file))) {
    throw new Error('Select the firmware through the application file picker first.');
  }
  return path.resolve(file);
}

app.whenReady().then(() => {
  engine = new FlashEngine();
  windowRef = new BrowserWindow({
    width: 1200, height: 850,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true
    }
  });
  windowRef.loadFile(path.join(__dirname, 'index.html'));
  windowRef.on('closed', () => { windowRef = null; });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('tools', event => { assertWindowSender(event); return engine.tools(); });
ipcMain.handle('devices', event => { assertWindowSender(event); return engine.devices(); });
ipcMain.handle('info', (event, id) => { assertWindowSender(event); return engine.info(id); });
ipcMain.handle('select', async event => {
  assertWindowSender(event);
  const result = await dialog.showOpenDialog(windowRef, {
    properties: ['openFile'],
    filters: [{ name: 'Firmware', extensions: ['img', 'zip'] }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const selected = path.resolve(result.filePaths[0]);
  approvedFirmware.add(selected);
  return selected;
});
ipcMain.handle('inspect', (event, file) => {
  assertWindowSender(event);
  return engine.inspect(assertApprovedFirmware(file));
});
ipcMain.handle('flash', (event, request) => {
  assertWindowSender(event);
  const file = assertApprovedFirmware(request && request.file);
  return engine.flash({ ...request, file }, message => {
    if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send('log', message);
  });
});
ipcMain.handle('reboot', (event, id, mode) => {
  assertWindowSender(event);
  return engine.reboot(id, mode);
});
