int main() {
    vector<int> sorted{-1, 0, 3, 5, 9, 12};
    for (int t : {9, -1, 12, 2, 13, -5}) cout << binarySearch(sorted, t) << "\n";
    cout << binarySearch({}, 5) << "\n";
    cout << binarySearch({7}, 7) << "\n";

    vector<int> a{1, 3, 3, 3, 5, 8};
    for (int t : {0, 3, 4, 8, 9}) cout << lowerBound(a, t) << "\n";
    cout << lowerBound({}, 5) << "\n";
    cout << lowerBound({7}, 7) << "\n";

    cout << rotatedMinIndex({4, 5, 6, 7, 0, 1, 2}) << "\n";
    cout << rotatedMinIndex({1, 2, 3}) << "\n";  // not rotated
    cout << rotatedMinIndex({2, 1}) << "\n";
    cout << rotatedMinIndex({9}) << "\n";
    cout << rotatedMinIndex({3, 4, 5, 1, 2}) << "\n";
}
