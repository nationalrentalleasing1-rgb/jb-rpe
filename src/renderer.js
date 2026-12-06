'use strict';

const $ = id => document.getElementById(id);
let selectedDevice = null;
let selectedMode = null;
let selectedFirmware = null;

function log(message) {
  const target = $('log');
  target.textContent += '\n' + String(message);
  target.scrollTop = target.scrollHeight;
}

async function refresh() {
  try {
    $('tools').textContent = JSON.stringify(await jb.tools(), null, 2);
    const devices = await jb.devices();
    const host = $('devices');
    host.replaceChildren();
    if (!devices.length) host.textContent = 'No ADB/Fastboot devices detected.';
    for (const device of devices) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'device';
      item.disabled = !device.actionable;
      item.textContent = device.id + ' · ' + device.mode + ' · ' + device.state;
      item.addEventListener('click', () => {
        selectedDevice = device.id;
        selectedMode = device.mode;
        $('selected').textContent = 'Selected: ' + device.id + ' (' + device.mode + ')';
        for (const button of host.querySelectorAll('.device')) {
          button.dataset.active = String(button === item);
        }
      });
      host.append(item);
    }
  } catch (error) { log(error.message); }
}

$('refresh').addEventListener('click', refresh);
$('info').addEventListener('click', async () => {
  if (!selectedDevice) return log('Select a device first.');
  try { $('identity').textContent = JSON.stringify(await jb.info(selectedDevice), null, 2); }
  catch (error) { log(error.message); }
});

$('rebootBootloader').addEventListener('click', async () => {
  if (!selectedDevice || selectedMode !== 'adb') return log('Select an authorized ADB device first.');
  try { await jb.reboot(selectedDevice, 'bootloader'); log('Reboot-to-bootloader request sent.'); }
  catch (error) { log(error.message); }
});

$('rebootRecovery').addEventListener('click', async () => {
  if (!selectedDevice || selectedMode !== 'adb') return log('Select an authorized ADB device first.');
  try { await jb.reboot(selectedDevice, 'recovery'); log('Reboot-to-recovery request sent.'); }
  catch (error) { log(error.message); }
});

$('choose').addEventListener('click', async () => {
  try {
    selectedFirmware = await jb.select();
    if (!selectedFirmware) return;
    const info = await jb.inspect(selectedFirmware);
    $('filename').textContent = info.file + ' · ' + info.size + ' bytes';
    $('hash').textContent = 'Computed SHA-256: ' + info.sha256;
    $('expectedSha').value = '';
    log('Firmware selected and hashed. Independently verify this hash against the official source.');
  } catch (error) { log(error.message); }
});

$('flash').addEventListener('click', async () => {
  if (!selectedDevice || selectedMode !== 'fastboot' || !selectedFirmware) {
    return log('Select a Fastboot device and firmware first.');
  }
  if (!$('confirm').checked) return log('Confirm the exact model, region, source and hash first.');
  if (!window.confirm('This writes firmware and may erase data or make the phone unbootable. Continue only with verified compatible firmware.')) return;
  $('flash').disabled = true;
  try {
    const result = await jb.flash({
      id: selectedDevice, file: selectedFirmware,
      partition: $('partition').value,
      expectedProduct: $('product').value.trim(),
      expectedSha256: $('expectedSha').value.trim(), confirmed: true
    });
    log('FLASH RESULT: ' + JSON.stringify(result));
  } catch (error) { log('ABORTED: ' + error.message); }
  finally { $('flash').disabled = false; }
});

jb.onLog(log);
refresh();
