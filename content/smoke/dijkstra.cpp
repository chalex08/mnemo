void printDist(const vector<long long>& v) {
    for (size_t i = 0; i < v.size(); ++i) cout << (i ? " " : "") << v[i];
    cout << "\n";
}

int main() {
    // 0 -> 1 (4), 0 -> 2 (1), 2 -> 1 (2), 1 -> 3 (1), 2 -> 3 (5); node 4 unreachable
    vector<vector<pair<int, int>>> adj{{{1, 4}, {2, 1}}, {{3, 1}}, {{1, 2}, {3, 5}}, {}, {}};
    printDist(dijkstra(adj, 0));
    printDist(dijkstra(adj, 2));
    printDist(dijkstra({{}}, 0));                                     // single node
    printDist(dijkstra({{{1, 0}, {1, 3}}, {{0, 0}}}, 1));             // zero weights + parallel edges
    printDist(dijkstra({{{1, 1000000000}}, {{2, 1000000000}}, {{3, 1000000000}}, {}}, 0));  // needs 64-bit
}
