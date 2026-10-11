int main() {
    vector<int> a{1, 3, 3, 3, 5, 8};
    for (int t : {0, 3, 4, 8, 9}) cout << lowerBound(a, t) << "\n";
    cout << lowerBound({}, 5) << "\n";
    cout << lowerBound({7}, 7) << "\n";

    cout << rotatedMinIndex({4, 5, 6, 7, 0, 1, 2}) << "\n";
    cout << rotatedMinIndex({1, 2, 3}) << "\n";  // not rotated
    cout << rotatedMinIndex({2, 1}) << "\n";
    cout << rotatedMinIndex({9}) << "\n";

    // first_true on a numeric range: smallest x in [0, 100) with x * x >= 50.
    cout << firstTrue(0, 100, [](int x) { return x * x >= 50; }) << "\n";
    cout << firstTrue(0, 5, [](int) { return false; }) << "\n";  // none -> hi
}
