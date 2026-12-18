const indexURL = 'https://cdn.jsdelivr.net/pyodide/v0.24.1/full/';
let runtime;

const pythonCode = `
import io
import json
import sys
import traceback

def run(source, input_text):
    remaining = outputBytes

    def check_size(size):
        if size > remaining:
            # Notify the host before raising, even if the program catches the exception.
            onOverflow()
            raise SystemExit(1)

    class OutputBuffer(io.BytesIO):
        def seek(self, offset, whence=0):
            position = super().seek(offset, whence)
            if position > outputBytes:
                onOverflow()
                raise SystemExit(1)
            return position

        def write(self, data):
            nonlocal remaining
            size = memoryview(data).nbytes
            check_size(size)
            remaining -= size
            return super().write(data)

        def writelines(self, lines):
            for line in lines:
                self.write(line)

    class OutputStream(io.TextIOWrapper):
        def write(self, text):
            check_size(len(text))
            return super().write(text)

    stdin = io.TextIOWrapper(io.BytesIO(input_text.encode("utf-8")), encoding="utf-8")
    stdout = OutputStream(OutputBuffer(), encoding="utf-8", write_through=True)
    stderr = OutputStream(OutputBuffer(), encoding="utf-8", write_through=True)
    streams = sys.stdin, sys.stdout, sys.stderr
    status, exit_code, kind = "success", 0, None
    try:
        sys.stdin, sys.stdout, sys.stderr = stdin, stdout, stderr
        try:
            program = compile(source, "<editor>", "exec")
        except SyntaxError as error:
            status, exit_code, kind = "compile_error", 1, "compile"
            traceback.print_exception(type(error), error, None, file=stderr)
        else:
            try:
                exec(program, {"__name__": "__main__", "__file__": "<editor>"})
            except SystemExit as error:
                exit_code = error.code if isinstance(error.code, int) else (0 if error.code is None else 1)
                if exit_code:
                    status, kind = "runtime_error", "runtime"
                    if not isinstance(error.code, int):
                        print(error.code, file=stderr)
            except BaseException as error:
                status, exit_code = "runtime_error", 1
                kind = "memory" if isinstance(error, MemoryError) else "runtime"
                traceback.print_exception(type(error), error, error.__traceback__.tb_next, file=stderr)
    except MemoryError:
        status, exit_code, kind = "runtime_error", 1, "memory"
    finally:
        sys.stdin, sys.stdout, sys.stderr = streams
    # Sparse writes can leave zero-filled gaps. Replacement characters for
    # invalid bytes may also expand the final UTF-8 output.
    out = stdout.buffer.getvalue().decode("utf-8", errors="replace")
    err = stderr.buffer.getvalue().decode("utf-8", errors="replace")
    if len(out.encode("utf-8")) + len(err.encode("utf-8")) > outputBytes:
        onOverflow()
        raise SystemExit(1)
    return json.dumps({
        "status": status,
        "errorKind": kind,
        "exitCode": exit_code,
        "stdout": out,
        "stderr": err,
        "version": sys.version.split()[0],
    })

run(code, inputText)
`;

self.onmessage = async ({ data: { code, inputText, outputBytes } }) => {
  try {
    if (!runtime) {
      importScripts(indexURL + 'pyodide.js');
      runtime = await self.loadPyodide({ indexURL });
    }
    self.postMessage({ type: 'ready' });
    let overflow = false;
    const onOverflow = () => {
      if (!overflow) self.postMessage({ type: 'output' });
      overflow = true;
    };
    const globals = runtime.toPy({ code, inputText, outputBytes, onOverflow });
    try {
      const result = JSON.parse(runtime.runPython(pythonCode, { globals }));
      self.postMessage({ type: 'result', result });
    } finally {
      globals.destroy();
    }
  } catch (error) {
    if (/out of memory|MemoryError|Cannot enlarge memory/i.test(error.message)) {
      self.postMessage({ type: 'result', result: {
        status: 'runtime_error', errorKind: 'memory', message: 'Python 메모리가 부족합니다.',
      } });
    } else if (!runtime && (error.name === 'NetworkError' || /fetch|network/i.test(error.message))) {
      self.postMessage({ type: 'error', errorKind: 'network', message: 'Python을 다운로드하지 못했습니다.' });
    } else {
      self.postMessage({ type: 'error', errorKind: 'provider', message: 'Python 실행 환경에 오류가 발생했습니다.' });
    }
  }
};
