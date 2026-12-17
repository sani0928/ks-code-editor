import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { SnippetParser } from 'monaco-editor/esm/vs/editor/contrib/snippet/browser/snippetParser.js';
import { getAlgorithmSnippets } from '../lib/algorithmSnippets.js';

const languages = ['python', 'javascript', 'c', 'cpp', 'java'];
const labels = ['bfs', 'dfs', 'dijkstra', 'binarysearch', 'unionfind', 'segtree', 'fastio'];
const parser = new SnippetParser();

test('each language exposes seven distinct snippets with valid, linked Monaco placeholders', () => {
  for (const language of languages) {
    const snippets = getAlgorithmSnippets(language);
    assert.deepEqual(snippets.map(({ label }) => label), labels);
    for (const { label, detail, insertText } of snippets) {
      assert.match(detail, /[가-힣]/);
      const parsed = parser.parse(insertText);
      const groups = new Map();
      for (const placeholder of parsed.placeholders) {
        const { index } = placeholder;
        const value = placeholder.toString();
        if (groups.has(index)) assert.equal(value, groups.get(index));
        groups.set(index, value);
      }
      assert.deepEqual([...groups.keys()].sort((a, b) => a - b), Array.from({ length: groups.size }, (_, index) => index));
      assert.ok(groups.size > 1);
      assert.equal(groups.get(0), '');
      assert.equal(parsed.placeholders.filter(({ index }) => index === 0).length, 1);
      for (const index of [...groups.keys()].filter(Boolean)) assert.match(groups.get(index), /^\w+$/);
      assert.doesNotMatch(parsed.toString(), /\$(?:\d+|\{)/);
      for (const line of parsed.toString().split('\n')) {
        assert.equal(line.match(/^ */)[0].length % 4, 0, `${language}/${label}: ${line}`);
      }
    }
  }

  for (const language of [undefined, 'typescript', 'plaintext', 'constructor', 'toString', '__proto__']) {
    assert.deepEqual(getAlgorithmSnippets(language), []);
  }
  const snippets = getAlgorithmSnippets('python');
  snippets[0].label = 'modified';
  snippets.pop();
  assert.deepEqual(getAlgorithmSnippets('python').map(({ label }) => label), labels);
});

test('Python BFS selects the start vertex before the graph and preserves nested indentation', () => {
  const parsed = parser.parse(getAlgorithmSnippets('python')[0].insertText);
  const group = (index) => parsed.placeholders.filter((placeholder) => placeholder.index === index);
  assert.deepEqual(group(1).map(String), ['start', 'start', 'start']);
  assert.deepEqual(group(2).map(String), ['graph', 'graph', 'graph']);
  assert.match(parsed.toString(), /\n {12}queue\.append\(neighbor\)\n/);
});

const examples = {
  python: `graph = [[1, 2], [0, 3], [3], [], []]
assert bfs(graph, 0) == [0, 1, 1, 2, -1]
assert dfs(graph, 0) == [True, True, True, True, False]
assert dijkstra([[(1, 10), (2, 2), (3, 8)], [(3, 2)], [(1, 1), (3, 1)], [], []], 0) == [0, 3, 2, 3, float("inf")]
assert lower_bound([1, 2, 2, 4], 2) == 1 and lower_bound([1, 2], 5) == 2
assert lower_bound([], 3) == 0
uf = UnionFind(4)
assert uf.union(0, 1) and uf.union(2, 0) and not uf.union(0, 2)
assert uf.find(0) == uf.find(2) != uf.find(3)
tree = SegmentTree([4, 2, 7, 8, 1])
assert tree.query(1, 4) == 17
tree.set(2, -2)
assert tree.query(1, 4) == 8 and tree.query(2, 2) == 0 and tree.query(0, 5) == 13
assert sum(map(int, readline().split())) == 8
write("ok")
`,
  javascript: `const assert = require('node:assert/strict');
const graph = [[1, 2], [0, 3], [3], [], []];
assert.deepEqual(bfs(graph, 0), [0, 1, 1, 2, -1]);
assert.deepEqual(dfs(graph, 0), [true, true, true, true, false]);
assert.deepEqual(dijkstra([[[1, 10], [2, 2], [3, 8]], [[3, 2]], [[1, 1], [3, 1]], [], []], 0), [0, 3, 2, 3, Infinity]);
assert.equal(lowerBound([1, 2, 2, 4], 2), 1);
assert.equal(lowerBound([1, 2], 5), 2);
assert.equal(lowerBound([], 3), 0);
const uf = new UnionFind(4);
assert.ok(uf.union(0, 1) && uf.union(2, 0) && !uf.union(0, 2));
assert.equal(uf.find(0), uf.find(2));
assert.notEqual(uf.find(0), uf.find(3));
const tree = new SegmentTree([4, 2, 7, 8, 1]);
assert.equal(tree.query(1, 4), 17);
tree.set(2, -2);
assert.equal(tree.query(1, 4), 8);
assert.equal(tree.query(2, 2), 0);
assert.equal(tree.query(0, 5), 13);
assert.equal(readInt() + readInt(), 8);
write('ok');
`,
  c: `#include <assert.h>

int main(void) {
    const int offsets[] = {0, 2, 4, 5, 5, 5};
    const int neighbors[] = {1, 2, 0, 3, 3};
    int distance[5];
    bool visited[5];
    assert(bfs(5, offsets, neighbors, 0, distance) && dfs(5, offsets, neighbors, 0, visited));
    const int expected[] = {0, 1, 1, 2, -1};
    for (int i = 0; i < 5; i++) assert(distance[i] == expected[i] && visited[i] == (i < 4));
    const int weighted_offsets[] = {0, 3, 4, 6, 6, 6};
    const DijkstraEdge edges[] = {{1, 10}, {2, 2}, {3, 8}, {3, 2}, {1, 1}, {3, 1}};
    long long shortest[5];
    assert(dijkstra(5, weighted_offsets, edges, 0, shortest));
    const long long expected_shortest[] = {0, 3, 2, 3, LLONG_MAX};
    for (int i = 0; i < 5; i++) assert(shortest[i] == expected_shortest[i]);
    const int sorted[] = {1, 2, 2, 4};
    assert(lower_bound(sorted, 4, 2) == 1 && lower_bound(sorted, 4, 5) == 4);
    assert(lower_bound(NULL, 0, 3) == 0);
    int parent[4], size[4];
    uf_init(parent, size, 4);
    assert(uf_union(parent, size, 0, 1) && uf_union(parent, size, 2, 0) && !uf_union(parent, size, 0, 2));
    assert(uf_find(parent, 0) == uf_find(parent, 2) && uf_find(parent, 0) != uf_find(parent, 3));
    const long long values[] = {4, 2, 7, 8, 1};
    long long tree[10];
    seg_build(tree, values, 5);
    assert(seg_query(tree, 5, 1, 4) == 17);
    seg_set(tree, 5, 2, -2);
    assert(seg_query(tree, 5, 1, 4) == 8 && seg_query(tree, 5, 2, 2) == 0 && seg_query(tree, 5, 0, 5) == 13);
    long long a, b;
    assert(read_int(&a) && read_int(&b) && a + b == 8 && !read_int(&a));
    printf("ok");
    return 0;
}
`,
  cpp: `#include <cassert>

int main() {
    fastIO();
    const std::vector<std::vector<int>> graph{{1, 2}, {0, 3}, {3}, {}, {}};
    assert(bfs(graph, 0) == std::vector<int>({0, 1, 1, 2, -1}));
    assert(dfs(graph, 0) == std::vector<bool>({true, true, true, true, false}));
    const std::vector<std::vector<std::pair<int, long long>>> weighted{
        {{1, 10}, {2, 2}, {3, 8}}, {{3, 2}}, {{1, 1}, {3, 1}}, {}, {}
    };
    assert(dijkstra(weighted, 0) == std::vector<long long>({0, 3, 2, 3, std::numeric_limits<long long>::max()}));
    assert(lowerBound({1, 2, 2, 4}, 2) == 1 && lowerBound({1, 2}, 5) == 2 && lowerBound({}, 3) == 0);
    UnionFind uf(4);
    assert(uf.unite(0, 1) && uf.unite(2, 0) && !uf.unite(0, 2));
    assert(uf.find(0) == uf.find(2) && uf.find(0) != uf.find(3));
    SegmentTree tree({4, 2, 7, 8, 1});
    assert(tree.query(1, 4) == 17);
    tree.set(2, -2);
    assert(tree.query(1, 4) == 8 && tree.query(2, 2) == 0 && tree.query(0, 5) == 13);
    int a, b;
    assert(std::cin >> a >> b && a + b == 8);
    std::cout << "ok";
}
`,
  java: `public static void main(String[] args) throws Exception {
    int[][] graph = {{1, 2}, {0, 3}, {3}, {}, {}};
    assert java.util.Arrays.equals(bfs(graph, 0), new int[]{0, 1, 1, 2, -1});
    assert java.util.Arrays.equals(dfs(graph, 0), new boolean[]{true, true, true, true, false});
    DijkstraEdge[][] weighted = {
        {new DijkstraEdge(1, 10), new DijkstraEdge(2, 2), new DijkstraEdge(3, 8)},
        {new DijkstraEdge(3, 2)}, {new DijkstraEdge(1, 1), new DijkstraEdge(3, 1)}, {}, {}
    };
    assert java.util.Arrays.equals(dijkstra(weighted, 0), new long[]{0, 3, 2, 3, Long.MAX_VALUE});
    assert lowerBound(new int[]{1, 2, 2, 4}, 2) == 1 && lowerBound(new int[]{1, 2}, 5) == 2;
    assert lowerBound(new int[0], 3) == 0;
    UnionFind uf = new UnionFind(4);
    assert uf.union(0, 1) && uf.union(2, 0) && !uf.union(0, 2);
    assert uf.find(0) == uf.find(2) && uf.find(0) != uf.find(3);
    SegmentTree tree = new SegmentTree(new long[]{4, 2, 7, 8, 1});
    assert tree.query(1, 4) == 17;
    tree.set(2, -2);
    assert tree.query(1, 4) == 8 && tree.query(2, 2) == 0 && tree.query(0, 5) == 13;
    assert nextLong() + nextLong() == 8;
    out.print("ok");
    out.flush();
}
`,
};

const commands = {
  python: [['python3'], ['python'], ['py', '-3']],
  javascript: [[process.execPath]],
  c: [['cc'], ['gcc'], ['clang']],
  cpp: [['c++'], ['g++'], ['clang++']],
  java: [['javac']],
};

function findTool(candidates) {
  return candidates.find(([command, ...args]) => (
    spawnSync(command, [...args, '--version'], { timeout: 10_000 }).status === 0
  ));
}

function runProcess(command, args, options) {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: 90_000, ...options });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${command} ${args.join(' ')}\n${result.stdout}${result.stderr}`);
  return result.stdout;
}

for (const language of languages) {
  test(`${language}: expand and run all seven snippets with real input and assertions`, (t) => {
    const native = language === 'c' || language === 'cpp';
    const msvc = native && process.platform === 'win32' && Boolean(process.env.VCToolsInstallDir);
    const tool = msvc ? ['cl'] : findTool(commands[language]);
    if (!tool || (language === 'java' && !findTool([['java']]))) {
      t.skip(`${language} runtime or compiler not found on PATH`);
      return;
    }

    const directory = mkdtempSync(join(tmpdir(), 'ks-editor-snippets-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const extension = { python: 'py', javascript: 'cjs' }[language] ?? language;
    const file = `Main.${extension}`;
    const snippets = getAlgorithmSnippets(language).map(({ insertText }) => parser.parse(insertText).toString());
    const code = [...snippets, examples[language]].join('\n');
    const program = language === 'java'
      ? `public class Main {\n${code.split('\n').map((line) => line && `    ${line}`).join('\n')}}\n`
      : code;
    writeFileSync(join(directory, file), program, 'utf8');

    const options = { cwd: directory, input: ' -17 \t+25\n' };
    const [command, ...args] = tool;
    if (native) {
      const exe = join(directory, process.platform === 'win32' ? 'example.exe' : 'example');
      const msvcMode = language === 'c' ? ['/std:c11'] : ['/std:c++14', '/EHsc'];
      const flags = msvc
        ? ['/nologo', '/utf-8', '/W4', '/WX', ...msvcMode, `/Fe${exe}`, file]
        : [`-std=${language === 'c' ? 'c11' : 'c++11'}`, '-Wall', '-Wextra', '-Werror', file, '-o', exe];
      runProcess(command, [...args, ...flags], options);
      assert.equal(runProcess(exe, [], options), 'ok');
    } else if (language === 'java') {
      runProcess(command, ['-encoding', 'UTF-8', file], options);
      assert.equal(runProcess('java', ['-ea', '-cp', '.', 'Main'], options), 'ok');
    } else {
      assert.equal(runProcess(command, [...args, file], options), 'ok');
    }
  });
}
