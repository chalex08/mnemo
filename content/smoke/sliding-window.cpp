int main() {
    cout << longestAtMostKDistinct({1, 2, 1, 2, 3}, 2) << "\n";
    cout << longestAtMostKDistinct({1, 2, 3}, 0) << "\n";
    cout << longestAtMostKDistinct({}, 2) << "\n";
    cout << longestAtMostKDistinct({4, 4, 4}, 1) << "\n";
    cout << longestAtMostKDistinct({1, 2, 3, 4}, 10) << "\n";

    cout << shortestWithSumAtLeast({2, 3, 1, 2, 4, 3}, 7) << "\n";
    cout << shortestWithSumAtLeast({1, 1, 1}, 5) << "\n";
    cout << shortestWithSumAtLeast({}, 1) << "\n";
    cout << shortestWithSumAtLeast({9}, 9) << "\n";
    cout << shortestWithSumAtLeast({1, 4, 4}, 0) << "\n";
}
