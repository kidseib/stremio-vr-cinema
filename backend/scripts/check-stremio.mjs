import { probeDeviceLink, rehearseDeviceLink } from '../tools/stremio-device.mjs';
import { serveClientSimLibrary } from '../tools/clientsim-import.mjs';

const [mode, option, ...extra] = process.argv.slice(2);
const useClientSim = mode === '--connect' && option === '--client-sim';
if (extra.length || !['--probe', '--connect'].includes(mode) || (option && !useClientSim)) {
  console.error('Usage: npm run stremio:check -- --probe | --connect [--client-sim]');
  process.exitCode = 2;
} else if (mode === '--connect' && !process.stdin.isTTY) {
  console.error('Run --connect in a private interactive terminal with an authorized test account.');
  process.exitCode = 2;
} else {
  const cancel = new AbortController();
  const onInterrupt = () => cancel.abort();
  process.on('SIGINT', onInterrupt);
  try {
    if (mode === '--probe') {
      await probeDeviceLink();
      console.log('Official Stremio device-link create and unapproved read passed.');
    } else {
      const library = await rehearseDeviceLink({
        signal: cancel.signal,
        onLink(link) {
          console.log('Open this short-lived link privately and approve it using your Stremio test account:');
          console.log(link);
        },
      });
      const playable = library.items.filter(item => item.mediaId !== null).length;
      console.log('Projected ' + library.items.length + ' library entries, with ' + playable + ' approved public trailers.');
      console.log('Stremio confirmed logout of the test device session.');

      if (useClientSim) {
        const outcome = await serveClientSimLibrary(library, {
          signal: cancel.signal,
          onLink(link) {
            console.log('Paste this private, one-use URL into the local Unity ClientSim library panel:');
            console.log(link);
          },
        });
        console.log('Local import ticket ' + outcome + '.');
        if (outcome !== 'redeemed') process.exitCode = 1;
      }
    }
  } catch (error) {
    console.error(error.name === 'AbortError' ? 'Device-link rehearsal cancelled.' : error.message);
    process.exitCode = 1;
  } finally {
    process.off('SIGINT', onInterrupt);
  }
}
