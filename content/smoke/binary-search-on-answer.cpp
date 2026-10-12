int main() {
    cout << boolalpha;
    cout << shipWithinDays({1, 2, 3, 4, 5, 6, 7, 8, 9, 10}, 5) << "\n";
    cout << shipWithinDays({3, 2, 2, 4, 1, 4}, 3) << "\n";
    cout << shipWithinDays({1, 2, 3, 1, 1}, 4) << "\n";
    cout << shipWithinDays({7}, 1) << "\n";
    cout << shipWithinDays({5, 5, 5}, 10) << "\n";  // more days than items: heaviest item wins
    cout << shipWithinDays({500, 500, 500, 500}, 1) << "\n";  // one day: the total

    // The feasibility check on its own: monotone in capacity.
    cout << canShip({1, 2, 3, 4, 5, 6, 7, 8, 9, 10}, 5, 14) << "\n";
    cout << canShip({1, 2, 3, 4, 5, 6, 7, 8, 9, 10}, 5, 15) << "\n";
    cout << canShip({1, 2, 3, 4, 5, 6, 7, 8, 9, 10}, 5, 16) << "\n";
}
