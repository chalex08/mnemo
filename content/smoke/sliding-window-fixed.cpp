void showOpt(optional<long long> v) {
    if (v) cout << *v << "\n";
    else cout << "none\n";
}

void show(const vector<int>& v) {
    if (v.empty()) cout << "-";
    for (size_t i = 0; i < v.size(); ++i) cout << (i ? " " : "") << v[i];
    cout << "\n";
}

int main() {
    showOpt(maxWindowSum({2, 1, 5, 1, 3, 2}, 3));
    showOpt(maxWindowSum({-4, -2, -7}, 1));
    showOpt(maxWindowSum({4, 4}, 2));
    showOpt(maxWindowSum({1, 2}, 3));
    showOpt(maxWindowSum({}, 1));

    show(permutationWindows("cbaebabacd", "abc"));
    show(permutationWindows("abab", "ab"));
    show(permutationWindows("a", "ab"));
    show(permutationWindows("aaa", "a"));
}
