void printGrid(const vector<vector<int>>& g) {
    cout << "rows=" << g.size() << "\n";
    for (const auto& row : g) {
        for (size_t i = 0; i < row.size(); ++i) cout << (i ? " " : "") << row[i];
        cout << "\n";
    }
}

int main() {
    vector<vector<int>> grid{{1, 1, 0, 1}, {1, 0, 0, 1}, {1, 1, 1, 1}};
    printGrid(gridBfs(grid, {{0, 0}}));
    printGrid(gridBfs(grid, {{0, 0}, {0, 3}, {0, 0}}));  // multi-source with a duplicate
    vector<vector<int>> walled{{1, 0, 1}};
    printGrid(gridBfs(walled, {{0, 0}}));                 // unreachable cell stays -1
    printGrid(gridBfs({}, {}));                            // empty grid
    cout << countComponents(grid) << "\n";
    cout << countComponents({{1, 0, 1}, {0, 1, 0}, {1, 0, 1}}) << "\n";
    cout << countComponents({{0}}) << "\n";
    cout << countComponents({}) << "\n";
}
