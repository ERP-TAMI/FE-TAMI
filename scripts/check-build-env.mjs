import { pathToFileURL } from 'node:url';

// The same build is published to dev and to prod, so it must not embed anything
// that belongs to one environment (an absolute or local API address).
export function checkBuildEnv(env = process.env) {
  const errors = [];
  const api = (env.VITE_API_BASE_URL ?? '').trim();
  if (!api) {
    errors.push('VITE_API_BASE_URL is required (use /api so one build works on every environment).');
  } else if (!api.startsWith('/') || api.startsWith('//')) {
    errors.push(
      'VITE_API_BASE_URL must be a same-origin path such as /api; an absolute URL ties the build to one environment (got "' + api + '").',
    );
  }
  if (!(env.VITE_APP_NAME ?? '').trim()) errors.push('VITE_APP_NAME is required.');
  return errors;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const errors = checkBuildEnv();
  if (errors.length > 0) {
    for (const error of errors) console.error('Build environment error: ' + error);
    process.exit(1);
  }
  console.log('Build environment is environment-neutral.');
}
