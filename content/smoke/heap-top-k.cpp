void print(const vector<int>& v) {
    if (v.empty()) cout << "empty";
    for (size_t i = 0; i < v.size(); ++i) cout << (i ? " " : "") << v[i];
    cout << "\n";
}

int main() {
    vector<pair<vector<int>, int>> cases = {
        {{}, 3},
        {{5}, 1},
        {{3, 1, 4, 1, 5, 9, 2, 6}, 3},
        {{2, 2, 2, 1}, 2},
        {{1, 1, 1, 2, 2, 3, 3, 3, 3, 4}, 2},
        {{-5, -1, -3}, 5},
    };
    for (const auto& [nums, k] : cases) {
        print(topKLargest(nums, k));
        print(topKFrequent(nums, k));
    }
}
