const indexURL = 'https://cdn.jsdelivr.net/pyodide/v0.24.1/full/';
let runtime;

const pythonCode = `
import io
import json
import sys
import traceback

def run(source, input_text):
    stdin = io.TextIOWrapper(io.BytesIO(input_text.encode("utf-8")), encoding="utf-8")
    stdout = io.TextIOWrapper(io.BytesIO(), encoding="utf-8", write_through=True)
    stderr = io.TextIOWrapper(io.BytesIO(), encoding="utf-8", write_through=True)
    streams = sys.stdin, sys.stdout, sys.stderr
    status, exit_code = "success", 0
    try:
        sys.stdin, sys.stdout, sys.stderr = stdin, stdout, stderr
        try:
            program = compile(source, "<editor>", "exec")
        except SyntaxError as error:
            status, exit_code = "compile_error", 1
            traceback.print_exception(type(error), error, None, file=stderr)
        else:
            try:
                exec(program, {"__name__": "__main__", "__file__": "<editor>"})
            except SystemExit as error:
                exit_code = error.code if isinstance(error.code, int) else (0 if error.code is None else 1)
                if exit_code:
                    status = "runtime_error"
                    if not isinstance(error.code, int):
                        print(error.code, file=stderr)
            except BaseException as error:
                status, exit_code = "runtime_error", 1
                traceback.print_exception(type(error), error, error.__traceback__.tb_next, file=stderr)
    finally:
        sys.stdin, sys.stdout, sys.stderr = streams
    return json.dumps({
        "status": status,
        "exitCode": exit_code,
        "stdout": stdout.buffer.getvalue().decode("utf-8", errors="replace"),
        "stderr": stderr.buffer.getvalue().decode("utf-8", errors="replace"),
        "version": sys.version.split()[0],
    })

run(code, inputText)
`;

self.onmessage = async ({ data: { code, inputText } }) => {
  try {
    if (!runtime) {
      importScripts(indexURL + 'pyodide.js');
      runtime = await self.loadPyodide({ indexURL });
    }
    self.postMessage({ type: 'ready' });
    const globals = runtime.toPy({ code, inputText });
    try {
      const result = JSON.parse(runtime.runPython(pythonCode, { globals }));
      self.postMessage({ type: 'result', result });
    } finally {
      globals.destroy();
    }
  } catch {
    self.postMessage({ type: 'error' });
  }
};
