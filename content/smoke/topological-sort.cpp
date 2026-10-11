void printOrder(const vector<int>& v) {
    cout << "[";
    for (size_t i = 0; i < v.size(); ++i) cout << (i ? " " : "") << v[i];
    cout << "]\n";
}

int main() {
    printOrder(topoSort(4, {{0, 1}, {0, 2}, {1, 3}, {2, 3}}));
    printOrder(topoSort(3, {{0, 1}, {1, 2}, {2, 0}}));          // cycle
    printOrder(topoSort(4, {{3, 0}, {0, 1}, {0, 1}}));          // duplicate edge, isolated node 2
    printOrder(topoSort(1, {}));
    printOrder(topoSort(0, {}));
    printOrder(topoSort(3, {{0, 1}, {1, 1}}));                  // self-loop is a cycle
}
