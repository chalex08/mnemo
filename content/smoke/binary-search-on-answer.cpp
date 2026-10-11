int main() {
    cout << minCapacity({1, 2, 3, 4, 5, 6, 7, 8, 9, 10}, 5) << "\n";
    cout << minCapacity({3, 2, 2, 4, 1, 4}, 3) << "\n";
    cout << minCapacity({1, 2, 3, 1, 1}, 4) << "\n";
    cout << minCapacity({7}, 1) << "\n";
    cout << minCapacity({5, 5, 5}, 10) << "\n";  // more days than items: heaviest item wins
    cout << minCapacity({1000000000, 1000000000, 1000000000}, 1) << "\n";  // sum exceeds int

    // min_feasible directly: smallest x in [1, 1e12] with x * x >= 1e12 + 1 (integer sqrt, rounded up).
    cout << minFeasible(1, 1000000000000LL, [](long long x) { return x >= 1000000000000LL / x + 1; }) << "\n";
    cout << minFeasible(4, 4, [](long long) { return true; }) << "\n";  // single-point range
}
