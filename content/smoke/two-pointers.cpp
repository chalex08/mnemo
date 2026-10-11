void showPair(pair<int, int> p) { cout << p.first << " " << p.second << "\n"; }

void dedupe(vector<int> a) {
    int n = removeDuplicatesSorted(a);
    cout << n << ":";
    for (int i = 0; i < n; ++i) cout << " " << a[i];
    cout << "\n";
}

int main() {
    showPair(pairWithSum({1, 3, 4, 6, 9}, 10));
    showPair(pairWithSum({2, 2}, 4));
    showPair(pairWithSum({5}, 10));
    showPair(pairWithSum({}, 0));
    showPair(pairWithSum({-3, 0, 2, 8}, 100));
    showPair(pairWithSum({2000000000, 2000000000}, -294967296));  // int overflow would fake a match

    dedupe({1, 1, 2, 3, 3, 3, 4});
    dedupe({7});
    dedupe({});
    dedupe({0, 0, 0});
}
