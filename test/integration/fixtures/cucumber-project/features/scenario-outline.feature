Feature: Scenario outline

  Scenario Outline: adds <a> and <b> to get <sum>
    Given the numbers <a> and <b>
    Then the sum is <sum>

    Examples:
      | a | b | sum |
      | 1 | 2 | 3   |
      | 4 | 5 | 9   |

  Scenario Outline: sums
    Given the numbers <a> and <b>
    Then the sum is <sum>

    Examples: small
      | a | b | sum |
      | 1 | 1 | 2   |
      | 1 | 2 | 3   |

    Examples: large
      | a  | b  | sum |
      | 10 | 20 | 30  |
