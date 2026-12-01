export const pairingPage = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>StremioVR Cinema — Mock library pairing</title>
<script src="/pair.js" defer></script>
</head>
<body>
<main>
<h1>Connect a mock library</h1>
<p>Choose a demo account, then paste its one-use URL into the cinema's private library panel within five minutes. Treat the URL like a password until it is used or revoked.</p>
<label>Demo account
<select id="account"><option value="alex">Alex</option><option value="sam">Sam</option></select>
</label>
<button type="button" id="create">Create import link</button>
<div id="link" hidden>
<label>Import URL <input id="url" type="text" readonly size="50" autocomplete="off" spellcheck="false"></label>
<button type="button" id="copy">Copy URL</button>
<button type="button" id="revoke">Revoke link</button>
</div>
<p id="status" role="status"></p>
</main>
</body>
</html>`;

export const pairingScript = `
const account = document.getElementById('account');
const link = document.getElementById('link');
const url = document.getElementById('url');
const status = document.getElementById('status');
const create = document.getElementById('create');
const revoke = document.getElementById('revoke');

async function post(path, body) {
  return fetch(path, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });
}

async function revokeCurrent() {
  if (!url.value) return;
  const ticket = url.value.split('/').pop();
  const reply = await post('/v1/revoke', {ticket});
  if (!reply.ok) throw Error('Revocation temporarily unavailable. The link expires within five minutes.');
  url.value = '';
  link.hidden = true;
}

create.onclick = async () => {
  create.disabled = revoke.disabled = true;
  try {
    await revokeCurrent();
    const reply = await post('/v1/imports', {account: account.value});
    if (!reply.ok) {
      status.textContent = reply.status === 429
        ? 'Too many links. Try again in a minute.'
        : 'Pairing is temporarily unavailable. The cinema still has an offline demo.';
      return;
    }
    const data = await reply.json();
    url.value = data.url;
    link.hidden = false;
    status.textContent = 'Link ready. Paste it into the cinema and choose Import.';
  } catch (error) {
    status.textContent = url.value
      ? 'The previous link could not be revoked. Try again or wait five minutes.'
      : 'Pairing could not reach the service.';
  } finally {
    create.disabled = revoke.disabled = false;
  }
};

document.getElementById('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(url.value);
    status.textContent = 'Copied to the clipboard.';
  } catch {
    url.select();
    status.textContent = 'Select and copy the URL manually.';
  }
};

revoke.onclick = async () => {
  create.disabled = revoke.disabled = true;
  try {
    await revokeCurrent();
    status.textContent = 'Link revoked. Clear the local library in VRChat to log out there.';
  } catch {
    status.textContent = 'Revocation temporarily unavailable. The link expires within five minutes.';
  } finally {
    create.disabled = revoke.disabled = false;
  }
};
`;
