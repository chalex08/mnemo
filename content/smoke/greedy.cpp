int main() {
    vector<vector<vector<int>>> schedules = {
        {},
        {{1, 2}},
        {{1, 3}, {2, 4}, {3, 5}, {0, 7}},
        {{1, 2}, {2, 3}, {3, 4}},              // touching ends are compatible
        {{1, 10}, {2, 3}, {4, 5}, {6, 7}},
        {{5, 6}, {5, 6}, {5, 6}},              // duplicates
    };
    for (const auto& s : schedules) cout << maxNonOverlapping(s) << "\n";
    vector<vector<int>> jumps = {{0}, {2, 3, 1, 1, 4}, {3, 2, 1, 0, 4}, {1, 0}, {2, 0, 0}};
    for (const auto& j : jumps) cout << (canReachEnd(j) ? "true" : "false") << "\n";
}
