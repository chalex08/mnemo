int main() {
    cout << boolalpha;
    for (string s : {"()[]{}", "([{}])", "(]", "([)]", "", "(", "]"}) cout << isBalanced(s) << "\n";

    cout << evalPostfix({"2", "1", "+", "3", "*"}) << "\n";
    cout << evalPostfix({"4", "13", "5", "/", "+"}) << "\n";
    cout << evalPostfix({"7", "-2", "/"}) << "\n";  // truncates toward zero: -3, not -4
    cout << evalPostfix({"42"}) << "\n";
    cout << evalPostfix({"3", "10", "-"}) << "\n";
}
