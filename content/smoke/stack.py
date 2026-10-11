for s in ["()[]{}", "([{}])", "(]", "([)]", "", "(", "]"]:
    print("true" if is_balanced(s) else "false")

print(eval_postfix(["2", "1", "+", "3", "*"]))
print(eval_postfix(["4", "13", "5", "/", "+"]))
print(eval_postfix(["7", "-2", "/"]))  # truncates toward zero: -3, not -4
print(eval_postfix(["42"]))
print(eval_postfix(["3", "10", "-"]))
