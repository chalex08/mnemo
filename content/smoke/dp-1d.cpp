int main() {
    vector<vector<int>> cases{{1, 2, 3, 1}, {2, 7, 9, 3, 1}, {}, {5}, {4, 4, 4, 4}, {2, 1, 1, 2}};
    for (const auto& nums : cases) cout << rob(nums) << " " << robMemo(nums) << "\n";
}
