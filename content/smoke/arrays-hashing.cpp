string joined(const vector<string>& v) {
    string out;
    for (size_t i = 0; i < v.size(); ++i) out += (i ? " " : "") + v[i];
    return out;
}

void show(const vector<int>& v) {
    if (v.empty()) cout << "-";
    for (size_t i = 0; i < v.size(); ++i) cout << (i ? " " : "") << v[i];
    cout << "\n";
}

void showGroups(vector<vector<string>> groups) {
    for (auto& g : groups) ranges::sort(g);
    ranges::sort(groups);  // canonical order: hash-map iteration order is unspecified
    if (groups.empty()) cout << "-";
    for (size_t i = 0; i < groups.size(); ++i) cout << (i ? " | " : "") << joined(groups[i]);
    cout << "\n";
}

int main() {
    show(twoSum({2, 7, 11, 15}, 9));
    show(twoSum({3, 2, 4}, 6));
    show(twoSum({3, 3}, 6));
    show(twoSum({5}, 10));
    show(twoSum({}, 1));
    show(twoSum({-2147483647 - 1, 2147483647, 1}, 2147483647 - 1));  // target - INT_MIN overflows int
    showGroups(groupByKey({"eat", "tea", "tan", "ate", "nat", "bat"}));
    showGroups(groupByKey({"ab", "ba", "ab", "c"}));
    showGroups(groupByKey({""}));
    showGroups(groupByKey({}));
}
