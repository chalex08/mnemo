void show(const vector<long long>& v) {
    if (v.empty()) cout << "-";
    for (size_t i = 0; i < v.size(); ++i) cout << (i ? " " : "") << v[i];
    cout << "\n";
}

int main() {
    vector<int> a{3, -1, 4, 1, 5};
    auto prefix = buildPrefix(a);
    show(prefix);
    cout << prefix[4] - prefix[1] << "\n";  // sum of a[1..3]
    show(buildPrefix({}));
    show(buildPrefix({2000000000, 2000000000}));  // would overflow int

    cout << countSubarraysWithSum({1, 1, 1}, 2) << "\n";
    cout << countSubarraysWithSum({1, -1, 0}, 0) << "\n";
    cout << countSubarraysWithSum({}, 0) << "\n";
    cout << countSubarraysWithSum({5}, 5) << "\n";

    show(applyRangeAdds(5, {{1, 3, 2}, {2, 4, 3}, {0, 2, -2}}));
    show(applyRangeAdds(1, {{0, 0, 7}}));
    show(applyRangeAdds(3, {}));
}
