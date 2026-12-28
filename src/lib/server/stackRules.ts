// The signals the "what is behind this site" check looks for: response
// headers, HTML and cookie names for software, and the host names of CNAME,
// NS and MX records for providers. Order matters: the first match names a host.

export type Category = 'cdn' | 'hosting' | 'server' | 'framework' | 'cms' | 'analytics' | 'library' | 'dns' | 'mail' | 'security';

type Headers = Map<string, string>;
type Rule = { name: string; category: Category; header?: (h: Headers) => string | null; html?: RegExp; cookie?: RegExp };

const has = (name: string) => (h: Headers) => (h.has(name) ? name : null);
const headerMatch = (name: string, pattern: RegExp) => (h: Headers) => (pattern.test(h.get(name) ?? '') ? `${name}: ${h.get(name)}` : null);

export const RULES: Rule[] = [
  // CDNs and hosting platforms
  { name: 'Cloudflare', category: 'cdn', header: (h) => has('cf-ray')(h) ?? headerMatch('server', /^cloudflare/i)(h) },
  { name: 'Fastly', category: 'cdn', header: (h) => has('x-fastly-request-id')(h) ?? headerMatch('x-served-by', /cache-/i)(h) },
  { name: 'Amazon CloudFront', category: 'cdn', header: (h) => has('x-amz-cf-id')(h) ?? headerMatch('via', /cloudfront/i)(h) },
  { name: 'Akamai', category: 'cdn', header: (h) => headerMatch('server', /akamai/i)(h) ?? has('x-akamai-transformed')(h) },
  { name: 'Azure Front Door', category: 'cdn', header: has('x-azure-ref') },
  { name: 'Bunny CDN', category: 'cdn', header: (h) => headerMatch('server', /bunnycdn/i)(h) ?? has('cdn-requestid')(h) },
  { name: 'Vercel', category: 'hosting', header: (h) => has('x-vercel-id')(h) ?? headerMatch('server', /^vercel/i)(h) },
  { name: 'Netlify', category: 'hosting', header: (h) => has('x-nf-request-id')(h) ?? headerMatch('server', /netlify/i)(h) },
  // Pages writes "GitHub.com"; github.com itself writes "github.com".
  { name: 'GitHub Pages', category: 'hosting', header: (h) => headerMatch('server', /^GitHub\.com$/)(h) },
  { name: 'Cloudflare Pages', category: 'hosting', header: (h) => (h.has('cf-ray') && /pages\.dev/.test(h.get('access-control-allow-origin') ?? '') ? 'cf-ray + pages' : null) },
  { name: 'Firebase Hosting', category: 'hosting', header: (h) => headerMatch('x-served-by', /firebase/i)(h) },
  { name: 'Google', category: 'hosting', header: (h) => headerMatch('server', /^(gws|gfe|esf|Google Frontend)/i)(h) },
  { name: 'Shopify', category: 'hosting', header: (h) => has('x-shopid')(h) ?? has('x-shopify-stage')(h) },
  { name: 'Wix', category: 'hosting', header: has('x-wix-request-id') },
  { name: 'Squarespace', category: 'hosting', header: (h) => headerMatch('server', /squarespace/i)(h) },
  { name: 'Fly.io', category: 'hosting', header: (h) => has('fly-request-id')(h) ?? headerMatch('server', /^Fly/i)(h) },
  { name: 'Render', category: 'hosting', header: has('rndr-id') },
  { name: 'Heroku', category: 'hosting', header: (h) => headerMatch('via', /vegur/i)(h) },
  // Web servers
  { name: 'nginx', category: 'server', header: headerMatch('server', /nginx/i) },
  { name: 'OpenResty', category: 'server', header: headerMatch('server', /openresty/i) },
  { name: 'Apache', category: 'server', header: headerMatch('server', /apache/i) },
  { name: 'LiteSpeed', category: 'server', header: headerMatch('server', /litespeed/i) },
  { name: 'Caddy', category: 'server', header: headerMatch('server', /caddy/i) },
  { name: 'Microsoft IIS', category: 'server', header: headerMatch('server', /iis/i) },
  { name: 'Envoy', category: 'server', header: (h) => headerMatch('server', /envoy/i)(h) ?? has('x-envoy-upstream-service-time')(h) },
  // Fastly's own machines call themselves varnish too.
  { name: 'Varnish', category: 'server', header: (h) => (h.has('x-fastly-request-id') || /cache-/i.test(h.get('x-served-by') ?? '') ? null : (headerMatch('via', /varnish/i)(h) ?? has('x-varnish')(h))) },
  // Frameworks and languages
  { name: 'Next.js', category: 'framework', header: (h) => has('x-nextjs-cache')(h) ?? headerMatch('x-powered-by', /next\.js/i)(h), html: /\/_next\/static\// },
  { name: 'Nuxt', category: 'framework', html: /\/_nuxt\/|window\.__NUXT__/ },
  { name: 'Astro', category: 'framework', html: /\/_astro\/|<astro-island/ },
  { name: 'SvelteKit', category: 'framework', html: /__sveltekit|\/_app\/immutable\// },
  { name: 'Remix', category: 'framework', html: /window\.__remixContext/ },
  { name: 'Gatsby', category: 'framework', html: /id="___gatsby"/ },
  { name: 'Angular', category: 'framework', html: /ng-version="/ },
  { name: 'Vue.js', category: 'framework', html: /data-v-app|data-server-rendered="true"/ },
  { name: 'React', category: 'framework', html: /data-reactroot|react-dom/ },
  { name: 'PHP', category: 'framework', header: headerMatch('x-powered-by', /php/i), cookie: /^PHPSESSID$/ },
  { name: 'ASP.NET', category: 'framework', header: (h) => headerMatch('x-powered-by', /asp\.net/i)(h) ?? has('x-aspnet-version')(h), cookie: /^ASP\.NET_SessionId$/ },
  { name: 'Express', category: 'framework', header: headerMatch('x-powered-by', /express/i), cookie: /^connect\.sid$/ },
  { name: 'Laravel', category: 'framework', cookie: /^laravel_session$/ },
  { name: 'Java', category: 'framework', cookie: /^JSESSIONID$/ },
  { name: 'Ruby on Rails', category: 'framework', header: has('x-runtime'), cookie: /^_.*_session$/ },
  // CMS and site builders
  { name: 'WordPress', category: 'cms', html: /\/wp-content\/|\/wp-includes\//, cookie: /^wordpress_/ },
  { name: 'Drupal', category: 'cms', header: (h) => has('x-drupal-cache')(h) ?? headerMatch('x-generator', /drupal/i)(h), html: /Drupal\.settings|\/sites\/default\/files\// },
  { name: 'Joomla', category: 'cms', html: /\/media\/jui\/|content="Joomla/ },
  { name: 'Ghost', category: 'cms', html: /content="Ghost /, header: has('x-ghost-cache-status') },
  { name: 'Hugo', category: 'cms', html: /content="Hugo / },
  { name: 'Jekyll', category: 'cms', html: /content="Jekyll / },
  { name: 'Docusaurus', category: 'cms', html: /content="Docusaurus/ },
  { name: 'Notion', category: 'cms', html: /notion-static\.com|class="notion-/ },
  { name: 'STUDIO', category: 'cms', html: /studio\.design/ },
  { name: 'Framer', category: 'cms', html: /framerusercontent\.com|data-framer-/ },
  { name: 'Webflow', category: 'cms', html: /data-wf-site=/ },
  // Analytics and add-ons
  { name: 'Google Analytics', category: 'analytics', html: /googletagmanager\.com\/gtag|google-analytics\.com\/(analytics|ga)\.js/ },
  { name: 'Google Tag Manager', category: 'analytics', html: /googletagmanager\.com\/gtm\.js/ },
  { name: 'Cloudflare Web Analytics', category: 'analytics', html: /static\.cloudflareinsights\.com/ },
  { name: 'Vercel Analytics', category: 'analytics', html: /\/_vercel\/insights|\/_vercel\/speed-insights/ },
  { name: 'Plausible', category: 'analytics', html: /plausible\.io\/js/ },
  { name: 'Umami', category: 'analytics', html: /data-website-id="[0-9a-f-]{36}"/ },
  { name: 'Microsoft Clarity', category: 'analytics', html: /clarity\.ms\/tag/ },
  { name: 'Hotjar', category: 'analytics', html: /static\.hotjar\.com/ },
  { name: 'Google Fonts', category: 'library', html: /fonts\.googleapis\.com/ },
  { name: 'jQuery', category: 'library', html: /jquery(\.min)?\.js|jquery-\d/ },
  { name: 'Bootstrap', category: 'library', html: /bootstrap(\.min)?\.(css|js)/ },
  { name: 'Font Awesome', category: 'library', html: /font-?awesome/i },
  { name: 'reCAPTCHA', category: 'security', html: /google\.com\/recaptcha/ },
  { name: 'Cloudflare Turnstile', category: 'security', html: /challenges\.cloudflare\.com\/turnstile/ },
  { name: 'hCaptcha', category: 'security', html: /hcaptcha\.com\/1\/api\.js/ },
];

// DNS hosting and mail, from the names of the name servers and mail servers.
export const DNS_PROVIDERS: [RegExp, string][] = [
  [/\.cloudflare\.com$/, 'Cloudflare DNS'], [/awsdns/, 'Amazon Route 53'], [/googledomains\.com$|\.google\.com$/, 'Google Cloud DNS'],
  [/azure-dns/, 'Azure DNS'], [/vercel-dns\.com$/, 'Vercel DNS'], [/nsone\.net$/, 'NS1'], [/netlify/, 'Netlify DNS'], [/dnsimple/, 'DNSimple'],
  [/domaincontrol\.com$/, 'GoDaddy'], [/registrar-servers\.com$/, 'Namecheap'], [/dnsv\.jp$|onamae\.com$/, 'お名前.com'], [/xserver\.jp$/, 'エックスサーバー'],
  [/sakura\.ad\.jp$/, 'さくらインターネット'], [/value-domain\.com$/, 'バリュードメイン'], [/conoha\.io$/, 'ConoHa'], [/digitalocean\.com$/, 'DigitalOcean'],
  [/linode\.com$/, 'Linode'], [/hetzner/, 'Hetzner'], [/ovh\.net$/, 'OVH'], [/porkbun\.com$/, 'Porkbun'], [/name\.com$/, 'Name.com'], [/dynect\.net$/, 'Oracle Dyn'],
  [/ultradns/, 'UltraDNS'], [/akam\.net$|akamaiedge/, 'Akamai'], [/wixdns\.net$/, 'Wix'], [/squarespacedns/, 'Squarespace'], [/gandi\.net$/, 'Gandi'],
];
export const MAIL_PROVIDERS: [RegExp, string][] = [
  [/(^|\.)google\.com$|googlemail\.com$/, 'Google Workspace / Gmail'], [/outlook\.com$|protection\.outlook\.com$/, 'Microsoft 365'], [/icloud\.com$/, 'iCloud'],
  [/protonmail\.ch$/, 'Proton Mail'], [/zoho\./, 'Zoho Mail'], [/mx\.cloudflare\.net$/, 'Cloudflare Email Routing'], [/messagingengine\.com$/, 'Fastmail'],
  [/amazonaws\.com$|amazonses/, 'Amazon SES'], [/mailgun\.org$/, 'Mailgun'], [/sendgrid\.net$/, 'SendGrid'], [/yandex/, 'Yandex'], [/improvmx\.com$/, 'ImprovMX'],
  [/forwardemail\.net$/, 'Forward Email'], [/mimecast/, 'Mimecast'], [/pphosted\.com$/, 'Proofpoint'], [/barracudanetworks/, 'Barracuda'], [/xserver\.jp$/, 'エックスサーバー'],
  [/sakura\.ne\.jp$/, 'さくらのメール'], [/kagoya\.net$/, 'KAGOYA'], [/secureserver\.net$/, 'GoDaddy'], [/migadu\.com$/, 'Migadu'],
];

// Services that send mail for a domain, from the include: names in its SPF.
export const SPF_SERVICES: [RegExp, string][] = [
  [/salesforce\.com$/, 'Salesforce'], [/mcsv\.net$|mandrillapp\.com$/, 'Mailchimp'], [/zendesk\.com$/, 'Zendesk'], [/mktomail\.com$/, 'Marketo'],
  [/hubspotemail\.net$/, 'HubSpot'], [/sparkpostmail\.com$/, 'SparkPost'], [/mtasv\.net$|postmarkapp\.com$/, 'Postmark'], [/freshdesk\.com$|freshemail\.io$/, 'Freshdesk'],
  [/atlassian\.net$/, 'Atlassian'], [/shopify\.com$/, 'Shopify'], [/sendinblue\.com$|brevo\.com$/, 'Brevo'], [/mailjet\.com$/, 'Mailjet'], [/helpscoutemail\.com$/, 'Help Scout'],
  [/createsend\.com$/, 'Campaign Monitor'], [/firebasemail\.com$/, 'Firebase'], [/stripe\.com$/, 'Stripe'], [/spf\.mandrill/, 'Mailchimp'],
];

// Hosting that shows in the site's CNAME.
export const CNAME_HOSTS: { pattern: RegExp; name: string; category: Category }[] = [
  { pattern: /cloudfront\.net$/, name: 'Amazon CloudFront', category: 'cdn' },
  { pattern: /fastly\.net$/, name: 'Fastly', category: 'cdn' },
  { pattern: /akamaiedge\.net$|edgekey\.net$|edgesuite\.net$/, name: 'Akamai', category: 'cdn' },
  { pattern: /vercel-dns\.com$|vercel\.app$/, name: 'Vercel', category: 'hosting' },
  { pattern: /netlify\.app$/, name: 'Netlify', category: 'hosting' },
  { pattern: /github\.io$/, name: 'GitHub Pages', category: 'hosting' },
  { pattern: /pages\.dev$/, name: 'Cloudflare Pages', category: 'hosting' },
  { pattern: /herokudns\.com$/, name: 'Heroku', category: 'hosting' },
  { pattern: /azurewebsites\.net$|azureedge\.net$/, name: 'Microsoft Azure', category: 'hosting' },
];
