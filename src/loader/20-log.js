  // ---- 20-log ----
  // One channel: the console of this copy's loaderWindow, in debug only
  // (config.debug). Outside debug the loader writes nothing and keeps nothing.
  // Window arguments are logged as their URL, resolved only when debug is on,
  // so callers pass `win` itself rather than X.safeUrl(win).
  X.LOG_PREFIX = '[bnz.XsltPatch]';

  X.safeUrl = function (win) {
    try {
      return String(win.location.href);
    } catch (e) {
      return '(cross-origin)';
    }
  };

  X.isDebug = function () {
    return !!(X.state && X.state.config.debug && loaderWindow.console);
  };

  X.isWindowObject = function (value) {
    try {
      return !!value && typeof value === 'object' && value.window === value;
    } catch (e) {
      return false;
    }
  };

  X.writeLog = function (method, args) {
    var target = loaderWindow.console;
    var line = [X.LOG_PREFIX];
    for (var i = 0; i < args.length; i++) {
      line.push(X.isWindowObject(args[i]) ? X.safeUrl(args[i]) : args[i]);
    }
    (target[method] || target.log).apply(target, line);
  };

  // X.debug(action, [win], [detail...])
  X.debug = function () {
    if (X.isDebug()) {
      X.writeLog('log', arguments);
    }
  };

  // Failures. Silent outside debug too: Ribbon.enable must leave no trace.
  X.warn = function () {
    if (X.isDebug()) {
      X.writeLog('warn', arguments);
    }
  };
