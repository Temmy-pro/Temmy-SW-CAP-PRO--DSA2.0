function normalizePath(path) {
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class Router {
  #routes = [];

  add(method, path, handler) {
    if (typeof method !== 'string' || method.length === 0) {
      throw new TypeError('Route method must be a non-empty string.');
    }
    if (typeof path !== 'string' || !path.startsWith('/')) {
      throw new TypeError('Route path must be an absolute path.');
    }
    if (typeof handler !== 'function') {
      throw new TypeError('Route handler must be a function.');
    }

    const normalizedPath = normalizePath(path);
    const parameterNames = [];
    const segments = normalizedPath === '/' ? [] : normalizedPath.slice(1).split('/');
    const pattern =
      segments.length === 0
        ? /^\/$/
        : new RegExp(
            `^/${segments
              .map((segment) => {
                if (!segment.startsWith(':')) {
                  return escapeRegExp(segment);
                }

                const name = segment.slice(1);
                if (name.length === 0 || parameterNames.includes(name)) {
                  throw new TypeError('Route parameters must have unique, non-empty names.');
                }
                parameterNames.push(name);
                return '([^/]+)';
              })
              .join('/')}$`,
          );

    this.#routes.push({
      method: method.toUpperCase(),
      path: normalizedPath,
      parameterNames,
      pattern,
      handler,
    });
    return this;
  }

  match(method, requestPath) {
    if (typeof method !== 'string' || typeof requestPath !== 'string') {
      return undefined;
    }

    const pathname = normalizePath(new URL(requestPath, 'http://localhost').pathname);
    const requestedMethod = method.toUpperCase();

    for (const route of this.#routes) {
      if (route.method !== requestedMethod) {
        continue;
      }

      const match = route.pattern.exec(pathname);
      if (match === null) {
        continue;
      }

      const params = {};
      route.parameterNames.forEach((name, index) => {
        params[name] = decodeURIComponent(match[index + 1]);
      });
      return { handler: route.handler, params };
    }

    return undefined;
  }
}
