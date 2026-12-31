import webpush from 'web-push';
// Run locally once. Store the private key in Vercel only; do not commit stdout.
console.log(JSON.stringify(webpush.generateVAPIDKeys(),null,2));
