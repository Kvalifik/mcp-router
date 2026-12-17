// EU sites live on a separate Webflow deployment with its own staging domain.
const HOSTS = {
  us: {site:'webflow.io', app:'webflow.com'},
  eu: {site:'eu.webflow.io', app:'eu.webflow.com'}
};
function projectUrl(shortName, destination, region = 'us') {
  if (typeof shortName !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(shortName)) throw new Error('Invalid project address');
  if (typeof region !== 'string' || !Object.hasOwn(HOSTS, region)) throw new Error('Unknown Webflow region');
  if (destination === 'site') return `https://${shortName}.${HOSTS[region].site}/`;
  if (destination === 'designer') return `https://${HOSTS[region].app}/design/${shortName}`;
  throw new Error('Unknown project destination');
}
module.exports = { projectUrl };
