void show(const vector<int>& v) {
    if (v.empty()) cout << "-";
    for (size_t i = 0; i < v.size(); ++i) cout << (i ? " " : "") << v[i];
    cout << "\n";
}

int main() {
    cout << maxWindowSum({2, 1, 5, 1, 3, 2}, 3) << "\n";
    cout << maxWindowSum({-4, -2, -7}, 1) << "\n";  // all negative: best is not 0
    cout << maxWindowSum({4, 4}, 2) << "\n";        // k == n: a single window
    cout << maxWindowSum({1, 2}, 2) << "\n";
    cout << maxWindowSum({5}, 1) << "\n";

    show(permutationWindows("cbaebabacd", "abc"));
    show(permutationWindows("abab", "ab"));
    show(permutationWindows("a", "ab"));
    show(permutationWindows("aaa", "a"));
}
