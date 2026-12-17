const descriptions = {
  bfs: '너비 우선 탐색 · 시작점에서 각 정점까지의 거리',
  dfs: '깊이 우선 탐색 · 시작점에서 도달할 수 있는 정점',
  dijkstra: '다익스트라 · 가중치가 음수가 아닌 그래프의 최단 거리',
  binarysearch: '이분 탐색 · 정렬된 배열에서 목표값 이상의 첫 위치',
  unionfind: '서로소 집합 · 경로 압축과 크기 기반 합치기',
  segtree: '세그먼트 트리 · 한 원소 변경과 구간 합 [left, right)',
  fastio: '빠른 입출력 · 표준 입력과 출력 준비',
};

function snippet(label, insertText, placement) {
  return {
    label,
    detail: placement ? `${descriptions[label]} · ${placement}` : descriptions[label],
    insertText,
  };
}

const python = [
  snippet('bfs', `from collections import deque


def bfs(\${2:graph}, \${1:start}):
    distance = [-1] * len($2)
    distance[$1] = 0
    queue = deque([$1])

    while queue:
        node = queue.popleft()
        for neighbor in $2[node]:
            if distance[neighbor] != -1:
                continue
            distance[neighbor] = distance[node] + 1
            queue.append(neighbor)

    return distance


$0`),
  snippet('dfs', `def dfs(\${2:graph}, \${1:start}):
    visited = [False] * len($2)
    visited[$1] = True
    stack = [$1]

    while stack:
        node = stack.pop()
        for neighbor in $2[node]:
            if not visited[neighbor]:
                visited[neighbor] = True
                stack.append(neighbor)

    return visited


$0`),
  snippet('dijkstra', `import heapq


def dijkstra(\${2:graph}, \${1:start}):
    # graph[node]에는 (이웃 정점, 가중치)를 저장합니다.
    distance = [float("inf")] * len($2)
    distance[$1] = 0
    heap = [(0, $1)]

    while heap:
        cost, node = heapq.heappop(heap)
        if cost != distance[node]:
            continue
        for neighbor, weight in $2[node]:
            next_cost = cost + weight
            if next_cost < distance[neighbor]:
                distance[neighbor] = next_cost
                heapq.heappush(heap, (next_cost, neighbor))

    return distance


$0`),
  snippet('binarysearch', `def lower_bound(\${1:values}, \${2:target}):
    left, right = 0, len($1)
    while left < right:
        mid = (left + right) // 2
        if $1[mid] < $2:
            left = mid + 1
        else:
            right = mid
    return left


$0`),
  snippet('unionfind', `class \${1:UnionFind}:
    def __init__(self, \${2:n}):
        self.parent = list(range($2))
        self.size = [1] * $2

    def find(self, node):
        while node != self.parent[node]:
            self.parent[node] = self.parent[self.parent[node]]
            node = self.parent[node]
        return node

    def union(self, a, b):
        a, b = self.find(a), self.find(b)
        if a == b:
            return False
        if self.size[a] < self.size[b]:
            a, b = b, a
        self.parent[b] = a
        self.size[a] += self.size[b]
        return True


$0`),
  snippet('segtree', `class \${1:SegmentTree}:
    def __init__(self, \${2:values}):
        self.n = len($2)
        self.tree = [0] * self.n + list($2)
        for node in range(self.n - 1, 0, -1):
            self.tree[node] = self.tree[2 * node] + self.tree[2 * node + 1]

    def set(self, index, value):
        node = self.n + index
        self.tree[node] = value
        while node > 1:
            node //= 2
            self.tree[node] = self.tree[2 * node] + self.tree[2 * node + 1]

    def query(self, left, right):
        left += self.n
        right += self.n
        total = 0
        while left < right:
            if left % 2:
                total += self.tree[left]
                left += 1
            if right % 2:
                right -= 1
                total += self.tree[right]
            left //= 2
            right //= 2
        return total


$0`),
  snippet('fastio', `import sys

\${1:readline} = sys.stdin.buffer.readline
\${2:write} = sys.stdout.write

$0`),
];

const javascript = [
  snippet('bfs', `function bfs(\${2:graph}, \${1:start}) {
    const distance = Array($2.length).fill(-1);
    distance[$1] = 0;
    const queue = [$1];

    for (let head = 0; head < queue.length; head++) {
        const node = queue[head];
        for (const neighbor of $2[node]) {
            if (distance[neighbor] !== -1) continue;
            distance[neighbor] = distance[node] + 1;
            queue.push(neighbor);
        }
    }

    return distance;
}

$0`),
  snippet('dfs', `function dfs(\${2:graph}, \${1:start}) {
    const visited = Array($2.length).fill(false);
    visited[$1] = true;
    const stack = [$1];

    while (stack.length) {
        const node = stack.pop();
        for (const neighbor of $2[node]) {
            if (visited[neighbor]) continue;
            visited[neighbor] = true;
            stack.push(neighbor);
        }
    }

    return visited;
}

$0`),
  snippet('dijkstra', `function dijkstra(\${2:graph}, \${1:start}) {
    // graph[node]에는 [이웃 정점, 가중치]를 저장합니다.
    const distance = Array($2.length).fill(Infinity);
    distance[$1] = 0;
    const heap = [[0, $1]];

    function push(entry) {
        let index = heap.length;
        heap.push(entry);
        while (index > 0) {
            const parent = Math.floor((index - 1) / 2);
            if (heap[parent][0] <= entry[0]) break;
            heap[index] = heap[parent];
            index = parent;
        }
        heap[index] = entry;
    }

    function pop() {
        const first = heap[0];
        const last = heap.pop();
        if (!heap.length) return first;

        let index = 0;
        while (2 * index + 1 < heap.length) {
            let child = 2 * index + 1;
            if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++;
            if (last[0] <= heap[child][0]) break;
            heap[index] = heap[child];
            index = child;
        }
        heap[index] = last;
        return first;
    }

    while (heap.length) {
        const [cost, node] = pop();
        if (cost !== distance[node]) continue;
        for (const [neighbor, weight] of $2[node]) {
            const nextCost = cost + weight;
            if (nextCost < distance[neighbor]) {
                distance[neighbor] = nextCost;
                push([nextCost, neighbor]);
            }
        }
    }

    return distance;
}

$0`),
  snippet('binarysearch', `function lowerBound(\${1:values}, \${2:target}) {
    let left = 0;
    let right = $1.length;
    while (left < right) {
        const mid = left + Math.floor((right - left) / 2);
        if ($1[mid] < $2) {
            left = mid + 1;
        } else {
            right = mid;
        }
    }
    return left;
}

$0`),
  snippet('unionfind', `class \${1:UnionFind} {
    constructor(\${2:n}) {
        this.parent = Array.from({ length: $2 }, (_, node) => node);
        this.size = Array($2).fill(1);
    }

    find(node) {
        while (node !== this.parent[node]) {
            this.parent[node] = this.parent[this.parent[node]];
            node = this.parent[node];
        }
        return node;
    }

    union(a, b) {
        a = this.find(a);
        b = this.find(b);
        if (a === b) return false;
        if (this.size[a] < this.size[b]) [a, b] = [b, a];
        this.parent[b] = a;
        this.size[a] += this.size[b];
        return true;
    }
}

$0`),
  snippet('segtree', `class \${1:SegmentTree} {
    constructor(\${2:values}) {
        this.n = $2.length;
        this.tree = Array(this.n).fill(0).concat($2);
        for (let node = this.n - 1; node > 0; node--) {
            this.tree[node] = this.tree[2 * node] + this.tree[2 * node + 1];
        }
    }

    set(index, value) {
        let node = this.n + index;
        this.tree[node] = value;
        while (node > 1) {
            node = Math.floor(node / 2);
            this.tree[node] = this.tree[2 * node] + this.tree[2 * node + 1];
        }
    }

    query(left, right) {
        left += this.n;
        right += this.n;
        let total = 0;
        while (left < right) {
            if (left % 2) total += this.tree[left++];
            if (right % 2) total += this.tree[--right];
            left = Math.floor(left / 2);
            right = Math.floor(right / 2);
        }
        return total;
    }
}

$0`),
  snippet('fastio', `const input = require('node:fs').readFileSync(0, 'utf8').trim();
const tokens = input ? input.split(/\\s+/) : [];
let cursor = 0;
const \${1:readInt} = () => Number(tokens[cursor++]);
const \${2:write} = (value) => process.stdout.write(String(value));

$0`),
];

const c = [
  snippet('bfs', `#include <stdbool.h>
#include <stdlib.h>

// 정점 v의 이웃은 neighbors[offsets[v] .. offsets[v + 1])에 있습니다.
bool bfs(int n, const int offsets[], const int neighbors[], int \${1:start}, int \${2:distance}[]) {
    int *queue = malloc((size_t)n * sizeof *queue);
    if (queue == NULL) return false;

    for (int i = 0; i < n; i++) $2[i] = -1;
    int head = 0, tail = 0;
    $2[$1] = 0;
    queue[tail++] = $1;

    while (head < tail) {
        int node = queue[head++];
        for (int edge = offsets[node]; edge < offsets[node + 1]; edge++) {
            int next = neighbors[edge];
            if ($2[next] != -1) continue;
            $2[next] = $2[node] + 1;
            queue[tail++] = next;
        }
    }

    free(queue);
    return true;
}

$0`, '파일 최상위에 삽입'),
  snippet('dfs', `#include <stdbool.h>
#include <stdlib.h>

// 정점 v의 이웃은 neighbors[offsets[v] .. offsets[v + 1])에 있습니다.
bool dfs(int n, const int offsets[], const int neighbors[], int \${1:start}, bool \${2:visited}[]) {
    int *stack = malloc((size_t)n * sizeof *stack);
    if (stack == NULL) return false;

    for (int i = 0; i < n; i++) $2[i] = false;
    int size = 0;
    $2[$1] = true;
    stack[size++] = $1;

    while (size > 0) {
        int node = stack[--size];
        for (int edge = offsets[node]; edge < offsets[node + 1]; edge++) {
            int next = neighbors[edge];
            if ($2[next]) continue;
            $2[next] = true;
            stack[size++] = next;
        }
    }

    free(stack);
    return true;
}

$0`, '파일 최상위에 삽입'),
  snippet('dijkstra', `#include <limits.h>
#include <stdbool.h>
#include <stdlib.h>

typedef struct {
    int to;
    long long weight;
} DijkstraEdge;

typedef struct {
    int node;
    long long cost;
} DijkstraEntry;

static void dijkstra_push(DijkstraEntry heap[], size_t *count, DijkstraEntry entry) {
    size_t index = (*count)++;
    while (index > 0) {
        size_t parent = (index - 1) / 2;
        if (heap[parent].cost <= entry.cost) break;
        heap[index] = heap[parent];
        index = parent;
    }
    heap[index] = entry;
}

static DijkstraEntry dijkstra_pop(DijkstraEntry heap[], size_t *count) {
    DijkstraEntry first = heap[0];
    DijkstraEntry last = heap[--(*count)];
    size_t index = 0;
    while (2 * index + 1 < *count) {
        size_t child = 2 * index + 1;
        if (child + 1 < *count && heap[child + 1].cost < heap[child].cost) child++;
        if (last.cost <= heap[child].cost) break;
        heap[index] = heap[child];
        index = child;
    }
    heap[index] = last;
    return first;
}

// 정점 v의 간선은 edges[offsets[v] .. offsets[v + 1])에 있습니다.
bool dijkstra(
    int n, const int offsets[], const DijkstraEdge edges[], int \${1:start}, long long \${2:distance}[]
) {
    DijkstraEntry *heap = malloc(((size_t)offsets[n] + 1) * sizeof *heap);
    if (heap == NULL) return false;

    for (int i = 0; i < n; i++) $2[i] = LLONG_MAX;
    $2[$1] = 0;
    size_t count = 0;
    dijkstra_push(heap, &count, (DijkstraEntry){$1, 0});

    while (count > 0) {
        DijkstraEntry current = dijkstra_pop(heap, &count);
        if (current.cost != $2[current.node]) continue;
        for (int i = offsets[current.node]; i < offsets[current.node + 1]; i++) {
            DijkstraEdge edge = edges[i];
            if (edge.weight > LLONG_MAX - current.cost) continue;
            long long next_cost = current.cost + edge.weight;
            if (next_cost < $2[edge.to]) {
                $2[edge.to] = next_cost;
                dijkstra_push(heap, &count, (DijkstraEntry){edge.to, next_cost});
            }
        }
    }

    free(heap);
    return true;
}

$0`, '파일 최상위에 삽입'),
  snippet('binarysearch', `int lower_bound(const int \${1:values}[], int n, int \${2:target}) {
    int left = 0, right = n;
    while (left < right) {
        int mid = left + (right - left) / 2;
        if ($1[mid] < $2) {
            left = mid + 1;
        } else {
            right = mid;
        }
    }
    return left;
}

$0`, '파일 최상위에 삽입'),
  snippet('unionfind', `#include <stdbool.h>

// parent와 size에는 각각 n개 원소를 담을 공간이 필요합니다.
void uf_init(int \${1:parent}[], int \${2:size}[], int n) {
    for (int i = 0; i < n; i++) {
        $1[i] = i;
        $2[i] = 1;
    }
}

int uf_find(int $1[], int node) {
    while (node != $1[node]) {
        $1[node] = $1[$1[node]];
        node = $1[node];
    }
    return node;
}

bool uf_union(int $1[], int $2[], int a, int b) {
    a = uf_find($1, a);
    b = uf_find($1, b);
    if (a == b) return false;
    if ($2[a] < $2[b]) {
        int temp = a;
        a = b;
        b = temp;
    }
    $1[b] = a;
    $2[a] += $2[b];
    return true;
}

$0`, '파일 최상위에 삽입'),
  snippet('segtree', `// tree에는 2 * n개 원소를 담을 공간이 필요합니다.
void seg_build(long long \${1:tree}[], const long long \${2:values}[], int n) {
    for (int i = 0; i < n; i++) $1[n + i] = $2[i];
    for (int node = n - 1; node > 0; node--) {
        $1[node] = $1[2 * node] + $1[2 * node + 1];
    }
}

void seg_set(long long $1[], int n, int index, long long value) {
    int node = n + index;
    $1[node] = value;
    while (node > 1) {
        node /= 2;
        $1[node] = $1[2 * node] + $1[2 * node + 1];
    }
}

long long seg_query(const long long $1[], int n, int left, int right) {
    left += n;
    right += n;
    long long total = 0;
    while (left < right) {
        if (left % 2) total += $1[left++];
        if (right % 2) total += $1[--right];
        left /= 2;
        right /= 2;
    }
    return total;
}

$0`, '파일 최상위에 삽입'),
  snippet('fastio', `#include <stdbool.h>
#include <stdio.h>

// 입력은 read_int, 출력은 printf를 사용합니다.
static int \${2:next_char}(void) {
    static unsigned char buffer[1 << 16];
    static size_t index, length;
    if (index == length) {
        length = fread(buffer, 1, sizeof buffer, stdin);
        index = 0;
        if (length == 0) return EOF;
    }
    return buffer[index++];
}

bool \${1:read_int}(long long *result) {
    int ch;
    do {
        ch = $2();
    } while (ch != EOF && ch <= ' ');

    bool negative = ch == '-';
    if (negative || ch == '+') ch = $2();
    if (ch < '0' || ch > '9') return false;

    long long value = 0;
    do {
        value = value * 10 - (ch - '0');
        ch = $2();
    } while (ch >= '0' && ch <= '9');
    *result = negative ? value : -value;
    return true;
}

$0`, '파일 최상위에 삽입'),
];

const cpp = [
  snippet('bfs', `#include <queue>
#include <vector>

std::vector<int> bfs(const std::vector<std::vector<int>>& \${2:graph}, int \${1:start}) {
    std::vector<int> distance($2.size(), -1);
    distance[$1] = 0;
    std::queue<int> queue;
    queue.push($1);

    while (!queue.empty()) {
        int node = queue.front();
        queue.pop();
        for (int neighbor : $2[node]) {
            if (distance[neighbor] != -1) continue;
            distance[neighbor] = distance[node] + 1;
            queue.push(neighbor);
        }
    }

    return distance;
}

$0`, '파일 최상위에 삽입'),
  snippet('dfs', `#include <vector>

std::vector<bool> dfs(const std::vector<std::vector<int>>& \${2:graph}, int \${1:start}) {
    std::vector<bool> visited($2.size(), false);
    visited[$1] = true;
    std::vector<int> stack{$1};

    while (!stack.empty()) {
        int node = stack.back();
        stack.pop_back();
        for (int neighbor : $2[node]) {
            if (visited[neighbor]) continue;
            visited[neighbor] = true;
            stack.push_back(neighbor);
        }
    }

    return visited;
}

$0`, '파일 최상위에 삽입'),
  snippet('dijkstra', `#include <functional>
#include <limits>
#include <queue>
#include <utility>
#include <vector>

// graph[node]에는 {이웃 정점, 가중치}를 저장합니다.
std::vector<long long> dijkstra(
    const std::vector<std::vector<std::pair<int, long long>>>& \${2:graph}, int \${1:start}
) {
    const auto inf = std::numeric_limits<long long>::max();
    std::vector<long long> distance($2.size(), inf);
    distance[$1] = 0;
    using Entry = std::pair<long long, int>;
    std::priority_queue<Entry, std::vector<Entry>, std::greater<Entry>> heap;
    heap.emplace(0, $1);

    while (!heap.empty()) {
        const auto current = heap.top();
        heap.pop();
        long long cost = current.first;
        int node = current.second;
        if (cost != distance[node]) continue;
        for (const auto& edge : $2[node]) {
            if (edge.second > inf - cost) continue;
            long long nextCost = cost + edge.second;
            if (nextCost < distance[edge.first]) {
                distance[edge.first] = nextCost;
                heap.emplace(nextCost, edge.first);
            }
        }
    }

    return distance;
}

$0`, '파일 최상위에 삽입'),
  snippet('binarysearch', `#include <vector>

int lowerBound(const std::vector<int>& \${1:values}, int \${2:target}) {
    int left = 0, right = static_cast<int>($1.size());
    while (left < right) {
        int mid = left + (right - left) / 2;
        if ($1[mid] < $2) {
            left = mid + 1;
        } else {
            right = mid;
        }
    }
    return left;
}

$0`, '파일 최상위에 삽입'),
  snippet('unionfind', `#include <numeric>
#include <utility>
#include <vector>

class \${1:UnionFind} {
    std::vector<int> parent, size;

public:
    explicit $1(int \${2:n}) : parent($2), size($2, 1) {
        std::iota(parent.begin(), parent.end(), 0);
    }

    int find(int node) {
        while (node != parent[node]) {
            parent[node] = parent[parent[node]];
            node = parent[node];
        }
        return node;
    }

    bool unite(int a, int b) {
        a = find(a);
        b = find(b);
        if (a == b) return false;
        if (size[a] < size[b]) std::swap(a, b);
        parent[b] = a;
        size[a] += size[b];
        return true;
    }
};

$0`, '파일 최상위에 삽입'),
  snippet('segtree', `#include <vector>

class \${1:SegmentTree} {
    int n;
    std::vector<long long> tree;

public:
    explicit $1(const std::vector<long long>& \${2:values})
        : n(static_cast<int>($2.size())), tree(2 * n) {
        for (int i = 0; i < n; i++) tree[n + i] = $2[i];
        for (int node = n - 1; node > 0; node--) {
            tree[node] = tree[2 * node] + tree[2 * node + 1];
        }
    }

    void set(int index, long long value) {
        int node = n + index;
        tree[node] = value;
        while (node > 1) {
            node /= 2;
            tree[node] = tree[2 * node] + tree[2 * node + 1];
        }
    }

    long long query(int left, int right) const {
        left += n;
        right += n;
        long long total = 0;
        while (left < right) {
            if (left % 2) total += tree[left++];
            if (right % 2) total += tree[--right];
            left /= 2;
            right /= 2;
        }
        return total;
    }
};

$0`, '파일 최상위에 삽입'),
  snippet('fastio', `#include <iostream>

void \${1:fastIO}() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);
}

// main() 첫 줄에서 $1()를 호출한 뒤 std::cin, std::cout을 사용합니다.
$0`, '파일 최상위에 삽입'),
];

const java = [
  snippet('bfs', `static int[] bfs(int[][] \${2:graph}, int \${1:start}) {
    int[] distance = new int[$2.length];
    java.util.Arrays.fill(distance, -1);
    distance[$1] = 0;

    int[] queue = new int[$2.length];
    int head = 0, tail = 0;
    queue[tail++] = $1;

    while (head < tail) {
        int node = queue[head++];
        for (int neighbor : $2[node]) {
            if (distance[neighbor] != -1) continue;
            distance[neighbor] = distance[node] + 1;
            queue[tail++] = neighbor;
        }
    }

    return distance;
}

$0`, '클래스 본문에 삽입'),
  snippet('dfs', `static boolean[] dfs(int[][] \${2:graph}, int \${1:start}) {
    boolean[] visited = new boolean[$2.length];
    visited[$1] = true;

    int[] stack = new int[$2.length];
    int size = 0;
    stack[size++] = $1;

    while (size > 0) {
        int node = stack[--size];
        for (int neighbor : $2[node]) {
            if (visited[neighbor]) continue;
            visited[neighbor] = true;
            stack[size++] = neighbor;
        }
    }

    return visited;
}

$0`, '클래스 본문에 삽입'),
  snippet('dijkstra', `static final class DijkstraEdge {
    final int to;
    final long weight;

    DijkstraEdge(int to, long weight) {
        this.to = to;
        this.weight = weight;
    }
}

static long[] dijkstra(DijkstraEdge[][] \${2:graph}, int \${1:start}) {
    long[] distance = new long[$2.length];
    java.util.Arrays.fill(distance, Long.MAX_VALUE);
    distance[$1] = 0;

    // 힙에는 {정점, 시작점에서의 거리}를 저장합니다.
    java.util.PriorityQueue<DijkstraEdge> heap = new java.util.PriorityQueue<>(
        java.util.Comparator.comparingLong(entry -> entry.weight)
    );
    heap.add(new DijkstraEdge($1, 0));

    while (!heap.isEmpty()) {
        DijkstraEdge current = heap.remove();
        if (current.weight != distance[current.to]) continue;
        for (DijkstraEdge edge : $2[current.to]) {
            if (edge.weight > Long.MAX_VALUE - current.weight) continue;
            long nextCost = current.weight + edge.weight;
            if (nextCost < distance[edge.to]) {
                distance[edge.to] = nextCost;
                heap.add(new DijkstraEdge(edge.to, nextCost));
            }
        }
    }

    return distance;
}

$0`, '클래스 본문에 삽입'),
  snippet('binarysearch', `static int lowerBound(int[] \${1:values}, int \${2:target}) {
    int left = 0, right = $1.length;
    while (left < right) {
        int mid = left + (right - left) / 2;
        if ($1[mid] < $2) {
            left = mid + 1;
        } else {
            right = mid;
        }
    }
    return left;
}

$0`, '클래스 본문에 삽입'),
  snippet('unionfind', `static final class \${1:UnionFind} {
    final int[] parent, size;

    $1(int \${2:n}) {
        parent = new int[$2];
        size = new int[$2];
        for (int i = 0; i < $2; i++) {
            parent[i] = i;
            size[i] = 1;
        }
    }

    int find(int node) {
        while (node != parent[node]) {
            parent[node] = parent[parent[node]];
            node = parent[node];
        }
        return node;
    }

    boolean union(int a, int b) {
        a = find(a);
        b = find(b);
        if (a == b) return false;
        if (size[a] < size[b]) {
            int temp = a;
            a = b;
            b = temp;
        }
        parent[b] = a;
        size[a] += size[b];
        return true;
    }
}

$0`, '클래스 본문에 삽입'),
  snippet('segtree', `static final class \${1:SegmentTree} {
    final int n;
    final long[] tree;

    $1(long[] \${2:values}) {
        n = $2.length;
        tree = new long[2 * n];
        System.arraycopy($2, 0, tree, n, n);
        for (int node = n - 1; node > 0; node--) {
            tree[node] = tree[2 * node] + tree[2 * node + 1];
        }
    }

    void set(int index, long value) {
        int node = n + index;
        tree[node] = value;
        while (node > 1) {
            node /= 2;
            tree[node] = tree[2 * node] + tree[2 * node + 1];
        }
    }

    long query(int left, int right) {
        left += n;
        right += n;
        long total = 0;
        while (left < right) {
            if (left % 2 == 1) total += tree[left++];
            if (right % 2 == 1) total += tree[--right];
            left /= 2;
            right /= 2;
        }
        return total;
    }
}

$0`, '클래스 본문에 삽입'),
  snippet('fastio', `static final java.io.BufferedInputStream \${1:input} = new java.io.BufferedInputStream(System.in);
static final java.io.PrintWriter \${2:out} = new java.io.PrintWriter(
    new java.io.BufferedWriter(new java.io.OutputStreamWriter(System.out))
);

static long nextLong() throws java.io.IOException {
    int ch;
    do {
        ch = $1.read();
    } while (ch != -1 && ch <= ' ');

    if (ch == -1) throw new java.io.EOFException();
    boolean negative = ch == '-';
    if (negative || ch == '+') ch = $1.read();
    if (ch < '0' || ch > '9') throw new NumberFormatException();

    long value = 0;
    do {
        value = value * 10 - (ch - '0');
        ch = $1.read();
    } while (ch >= '0' && ch <= '9');
    return negative ? value : -value;
}

// 출력을 모두 쓴 뒤 $2.flush()를 호출합니다.
$0`, '클래스 본문에 삽입'),
];

const snippetsByLanguage = { python, javascript, c, cpp, java };

export function getAlgorithmSnippets(languageId) {
  if (!Object.hasOwn(snippetsByLanguage, languageId)) return [];
  return snippetsByLanguage[languageId].map((entry) => ({ ...entry }));
}
