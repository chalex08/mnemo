int main() {
    UnionFind uf(6);
    vector<pair<int, int>> edges{{0, 1}, {1, 2}, {3, 4}, {2, 0}, {4, 3}, {2, 2}, {5, 0}};
    for (auto [a, b] : edges) cout << a << "-" << b << " " << (uf.unite(a, b) ? "true" : "false") << "\n";
    cout << "components " << uf.components << "\n";
    cout << (uf.find(2) == uf.find(5) ? "true" : "false") << "\n";
    cout << (uf.find(0) == uf.find(3) ? "true" : "false") << "\n";
    UnionFind single(1);
    cout << "components " << single.components << " " << (single.unite(0, 0) ? "true" : "false") << "\n";
}
