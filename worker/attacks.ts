// Reconoce intentos de ataque por la forma del pedido. Sirve para contarlos en las métricas y cortar los que vienen en la dirección.
// Lo que de verdad protege está en cada parte: consultas con parámetros, textos sin HTML, CSP y la llave del panel.

const FILES =
  /\/\.(env|git|aws|ssh|svn|htaccess|htpasswd|ds_store|vscode)|\/(backup|dump|database|db)[^/]*\.(sql|zip|tar|t?gz|bak)|\/config\.(json|ya?ml|php|ini)|id_rsa|\.(sql|bak)$/;
const OTHER_SYSTEMS =
  /\/wp-|wordpress|xmlrpc|phpmyadmin|\/pma\b|\.(php\d?|aspx?|jsp|cgi)(\/|$)|cgi-bin|\/vendor\/|\/actuator|\/solr\b|\/boaform|\/hnap1|\/owa\/|autodiscover/;

const PAYLOADS: [string, RegExp][] = [
  [
    'Inyección SQL',
    /\bunion\b[\s\S]{0,20}\bselect\b|['"]\s*(or|and)\s+['"\d][^=]{0,20}=|;\s*(drop\s+table|delete\s+from|insert\s+into|alter\s+table|update\s+\w+\s+set)\b|\bsleep\s*\(\s*\d|\bpg_sleep\b|\bwaitfor\s+delay\b|information_schema|sqlite_master|xp_cmdshell/,
  ],
  ['Código en la página (XSS)', /<\s*(script|iframe|object|embed)\b|<\s*\w+[^>]*\bon(error|load|click|focus|mouseover)\s*=|javascript\s*:/],
  ['Leer archivos del servidor', /\.\.[/\\]|\/etc\/(passwd|shadow)|c:\\+windows|php:\/\/|file:\/\//],
  ['Ejecutar comandos', /\$\{jndi:|;\s*(cat|wget|curl|bash|nc)\s|\|\s*(bash|sh|wget|curl)\b|\{\{\s*\d+\s*\*/],
];

// Los atacantes esconden los símbolos como %27 o %2527.
function plain(text: string) {
  let out = text;
  for (let i = 0; i < 2 && out.includes('%'); i++) {
    try {
      out = decodeURIComponent(out);
    } catch {
      break;
    }
  }
  return out.replace(/\+/g, ' ').toLowerCase();
}

const payloadIn = (text: string) => PAYLOADS.find(([, pattern]) => pattern.test(text))?.[0];

export function attackInUrl(url: URL) {
  const path = plain(url.pathname);
  if (FILES.test(path)) return 'Buscar claves o copias de la base';
  if (OTHER_SYSTEMS.test(path)) return 'Buscar fallas de otros sistemas';
  return payloadIn(path) ?? payloadIn(plain(url.search));
}

export const attackInBody = (text: string) => payloadIn(text.toLowerCase());
