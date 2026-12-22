const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const ts = require(require.resolve('typescript', { paths: [path.join(root, 'backend'), path.join(root, 'frontend'), __dirname] }));
module.exports = function load(relative, dependencies = {}) {
  const filename = path.resolve(root, relative), target = { exports: {} };
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename, compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
  }).outputText;
  const resolve = name => {
    if (Object.prototype.hasOwnProperty.call(dependencies, name)) return dependencies[name];
    if (name.startsWith('.')) return module.exports(path.relative(root, path.resolve(path.dirname(filename), name + '.ts')), dependencies);
    return require(require.resolve(name, { paths: [path.dirname(filename), __dirname] }));
  };
  new Function('require', 'module', 'exports', '__dirname', '__filename', output)(resolve, target, target.exports, path.dirname(filename), filename);
  return target.exports;
};
