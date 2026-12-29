// Equipo, sistema y navegador, según lo que el navegador dice de sí mismo.
export function readAgent(agent: string) {
  const os = /Android/.test(agent)
    ? 'Android'
    : /iPhone|iPad|iPod/.test(agent)
      ? 'iPhone o iPad'
      : /Windows/.test(agent)
        ? 'Windows'
        : /CrOS/.test(agent)
          ? 'ChromeOS'
          : /Mac OS/.test(agent)
            ? 'Mac'
            : /Linux/.test(agent)
              ? 'Linux'
              : 'Otro sistema';
  const browser = /Edg(A|iOS)?\//.test(agent)
    ? 'Edge'
    : /OPR\/|OPT\//.test(agent)
      ? 'Opera'
      : /SamsungBrowser\//.test(agent)
        ? 'Samsung Internet'
        : /MiuiBrowser\//.test(agent)
          ? 'Navegador de Xiaomi'
          : /FBAN|FBAV/.test(agent)
            ? 'Facebook'
            : /Instagram/.test(agent)
              ? 'Instagram'
              : /WhatsApp/.test(agent)
                ? 'WhatsApp'
                : /Firefox\/|FxiOS\//.test(agent)
                  ? 'Firefox'
                  : /Chrome\/|CriOS\//.test(agent)
                    ? 'Chrome'
                    : /Safari\//.test(agent)
                      ? 'Safari'
                      : 'otro navegador';
  // Los navegadores siempre empiezan con Mozilla (o con Opera, los viejos). Lo demás es un programa.
  const robot = !/^(Mozilla|Opera)\//.test(agent) || /bot|crawl|spider|slurp|preview|monitor|facebookexternalhit/i.test(agent);
  const kind = robot
    ? 'Robot'
    : /iPad|Tablet/.test(agent) || (/Android/.test(agent) && !/Mobile/.test(agent))
      ? 'Tableta'
      : /Mobi|iPhone|iPod|Android/.test(agent)
        ? 'Teléfono'
        : 'Computadora';
  return { os, browser, kind };
}

export function describeDevice(agent: string) {
  const { os, browser } = readAgent(agent);
  return `${browser} en ${os}`;
}
