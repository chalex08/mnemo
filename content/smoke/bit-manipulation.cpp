int main() {
    for (unsigned n : {0u, 1u, 11u, 128u, 255u}) cout << countBits(n) << " " << lowestBit(n) << "\n";
    cout << singleNumber({4, 1, 2, 1, 2}) << "\n";
    cout << singleNumber({7}) << "\n";
    cout << singleNumber({-3, 5, 5}) << "\n";
    for (const auto& sub : allSubsets({1, 2, 3})) {
        cout << "[";
        for (size_t i = 0; i < sub.size(); ++i) cout << (i ? " " : "") << sub[i];
        cout << "]";
    }
    cout << "\n" << allSubsets({}).size() << "\n";
}
