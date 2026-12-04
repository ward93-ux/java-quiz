# Вычитка: 15 код-разборов «Разбора»

Проверка 0.154: все 15 сниппетов компилируются на Java 11, вывод совпадает с эталоном. Код переформатирован (4 пробела).

## Что проверить

- **Q8, Q10, Q13** — закомментированные строки: объяснение должно говорить, что будет при раскомментировании.
- **Формулировки** — не расходятся ли с выводом.
- **Отступы** — уже переформатированы.

## Сводка

| # | Вывод | needsReview |
|---|---|---|
| Q1 | `Hello` | — |
| Q2 | `Local / Field` | — |
| Q3 | `10` | — |
| Q4 | `5` | — |
| Q5 | `14` | — |
| Q6 | `2` | — |
| Q7 | `Hi / Bye` | — |
| Q8 | `0` | да |
| Q9 | `3 / 6` | — |
| Q10 | `3` | да |
| Q11 | `42` | — |
| Q12 | `Java` | — |
| Q13 | `2 / 1` | да |
| Q14 | `20 / 10` | — |
| Q15 | `Hello, Alex` | — |

---

## Q1

```java
public class Q1 {
    String title;
    public static void main(String[] args) {
        Q1 q = new Q1();
        q.title = "Hello";
        System.out.println(q.title);
    }
}
```

**Ожидаемый вывод:**

```
Hello
```

**Построчно:**

- public class Q1 { — объявляется публичный класс Q1.
- String title; — внутри класса объявляется нестатическое поле title типа String, которое по умолчанию будет null.
- public static void main(String[] args) { — объявляется точка входа в программу, метод main с массивом строк в качестве аргумента.
- Q1 q = new Q1(); — создается новый объект класса Q1 и ссылка на него сохраняется в переменной q.
- q.title = "Hello"; — полю title созданного объекта присваивается значение "Hello".
- System.out.println(q.title); — в консоль выводится значение поля title, то есть Hello.

## Q2

```java
public class Q2 {
    String name;
    public static void main(String[] args) {
        String name = "Local";
        Q2 obj = new Q2();
        obj.name = "Field";
        System.out.println(name);
        System.out.println(obj.name);
    }
}
```

**Ожидаемый вывод:**

```
Local
Field
```

**Построчно:**

- public class Q2 { — объявляется публичный класс Q2.
- String name; — в классе объявляется нестатическое поле name типа String, которое по умолчанию равно null.
- public static void main(String[] args) { — объявляется метод main, точка входа в программу.
- String name = "Local"; — создается локальная переменная name типа String и ей присваивается значение "Local".
- Q2 obj = new Q2(); — создается новый объект класса Q2 и ссылка на него сохраняется в переменной obj.
- obj.name = "Field"; — полю name объекта obj присваивается "Field", после чего System.out.println(name); выводит "Local", а System.out.println(obj.name); выводит "Field".

## Q3

```java
public class Q3 {
    int x;
    Q3(int value) {
        x = value;
    }
    public static void main(String[] args) {
        Q3 a = new Q3(10);
        System.out.println(a.x);
    }
}
```

**Ожидаемый вывод:**

```
10
```

**Построчно:**

- public class Q3 { — объявляется публичный класс Q3.
- int x; — в классе объявляется нестатическое поле x типа int, которое по умолчанию равно 0.
- Q3(int value) { x = value; } — определяется конструктор, который принимает параметр value и присваивает его значение полю x текущего объекта.
- public static void main(String[] args) { — объявляется метод main, точка входа в программу.
- Q3 a = new Q3(10); — создается новый объект класса Q3, в конструктор передается 10, и поле x объекта инициализируется этим значением.
- System.out.println(a.x); — в консоль выводится значение поля x объекта a, то есть 10.

## Q4

```java
public class Q4 {
    int x;
    Q4(int x) {
        this.x = x;
    }
    public static void main(String[] args) {
        Q4 q = new Q4(5);
        System.out.println(q.x);
    }
}
```

**Ожидаемый вывод:**

```
5
```

**Построчно:**

- public class Q4 { — объявляется публичный класс Q4.
- int x; — в классе объявляется нестатическое поле x типа int, которое по умолчанию равно 0.
- Q4(int x) { this.x = x; } — определяется конструктор, который принимает параметр x и с помощью ключевого слова this присваивает его значение полю x текущего объекта.
- public static void main(String[] args) { — объявляется метод main, точка входа в программу.
- Q4 q = new Q4(5); — создается новый объект класса Q4, в конструктор передается 5, и поле x этого объекта инициализируется значением 5.
- System.out.println(q.x); — в консоль выводится значение поля x объекта q, то есть 5.

## Q5

```java
public class Q5 {
    int doubleIt(int n) {
        return n * 2;
    }
    public static void main(String[] args) {
        Q5 q = new Q5();
        int r = q.doubleIt(7);
        System.out.println(r);
    }
}
```

**Ожидаемый вывод:**

```
14
```

**Построчно:**

- public class Q5 { — объявляется публичный класс Q5.
- int doubleIt(int n) { return n * 2; } — определяется метод doubleIt, который принимает параметр n и возвращает результат его умножения на 2.
- public static void main(String[] args) { — объявляется метод main, точка входа в программу.
- Q5 q = new Q5(); — создается новый объект класса Q5 и ссылка на него сохраняется в переменной q.
- int r = q.doubleIt(7); — вызывается метод doubleIt у объекта q с аргументом 7, возвращенное значение (14) сохраняется в переменной r.
- System.out.println(r); — в консоль выводится значение переменной r, то есть 14.

## Q6

```java
public class Q6 {
    static int count = 0;
    Q6() {
        count++;
    }
    public static void main(String[] args) {
        new Q6();
        new Q6();
        System.out.println(Q6.count);
    }
}
```

**Ожидаемый вывод:**

```
2
```

**Построчно:**

- public class Q6 { — объявляется публичный класс Q6.
- static int count = 0; — создается статическое поле count типа int с начальным значением 0, общее для всех объектов класса.
- Q6() { count++; } — определяется конструктор без параметров, который при создании объекта увеличивает значение count на единицу.
- public static void main(String[] args) { — объявляется метод main, точка входа в программу.
- new Q6(); и new Q6(); — создаются два объекта класса Q6, при каждом вызове конструктора значение count увеличивается на 1.
- System.out.println(Q6.count); — в консоль выводится текущее значение count, равное 2.

## Q7

```java
public class Q7 {
    static void sayHi() {
        System.out.println("Hi");
    }
    void sayBye() {
        System.out.println("Bye");
    }
    public static void main(String[] args) {
        Q7.sayHi();
        new Q7().sayBye();
    }
}
```

**Ожидаемый вывод:**

```
Hi
Bye
```

**Построчно:**

- public class Q7 { — объявляется публичный класс Q7.
- static void sayHi() { System.out.println("Hi"); } — определяется статический метод sayHi, который выводит в консоль строку "Hi".
- void sayBye() { System.out.println("Bye"); } — определяется нестатический метод sayBye, который выводит в консоль строку "Bye".
- public static void main(String[] args) { — объявляется метод main, точка входа в программу.
- Q7.sayHi(); — вызывается статический метод sayHi напрямую через имя класса, в консоль выводится "Hi".
- new Q7().sayBye(); — создается новый объект класса Q7 и сразу вызывается его метод sayBye, в консоль выводится "Bye".

## Q8 · на проверку

```java
public class Q8 {
    int a; // поле
    public static void main(String[] args) {
        int b; // локальная переменная
        Q8 q = new Q8();
        System.out.println(q.a);
        // System.out.println(b); // раскомментируйте: что произойдет?
    }
}
```

**Ожидаемый вывод:**

```
0
```

**Построчно:**

- public class Q8 { — объявляется публичный класс Q8.
- int a; — в классе объявляется нестатическое поле a типа int, которое по умолчанию инициализируется значением 0.
- public static void main(String[] args) { — объявляется метод main, точка входа в программу.
- int b; — создается локальная переменная b типа int, которая пока не инициализирована значением.
- Q8 q = new Q8(); — создается новый объект класса Q8, его поле a имеет значение 0 по умолчанию.
- System.out.println(q.a); — в консоль выводится значение поля a объекта q (0), а при раскомментировании System.out.println(b); произойдет ошибка компиляции, так как локальная переменная b не инициализирована.

## Q9

```java
public class Q9 {
    int sum(int a, int b) {
        return a + b;
    }
    int sum(int a, int b, int c) {
        return a + b + c;
    }
    public static void main(String[] args) {
        Q9 q = new Q9();
        System.out.println(q.sum(1, 2));
        System.out.println(q.sum(1, 2, 3));
    }
}
```

**Ожидаемый вывод:**

```
3
6
```

**Построчно:**

- public class Q9 { — объявляется публичный класс Q9.
- int sum(int a, int b) { return a + b; } — определяется метод sum, который принимает два параметра a и b и возвращает их сумму.
- int sum(int a, int b, int c) { return a + b + c; } — перегруженная версия метода sum, которая принимает три параметра и возвращает их сумму.
- public static void main(String[] args) { — объявляется метод main, точка входа в программу.
- Q9 q = new Q9(); — создается новый объект класса Q9 и сохраняется в переменной q.
- System.out.println(q.sum(1, 2)); выводит 3, а System.out.println(q.sum(1, 2, 3)); выводит 6, так как вызываются разные перегруженные методы в зависимости от количества аргументов.

## Q10 · на проверку

```java
public class Q10 {
    public static void main(String[] args) {
        final int x = 3;
        // x = 4; // раскомментируйте: что произойдет?
        System.out.println(x);
    }
}
```

**Ожидаемый вывод:**

```
3
```

**Построчно:**

- public class Q10 { — объявляется публичный класс Q10.
- public static void main(String[] args) { — объявляется метод main, точка входа в программу.
- final int x = 3; — создается локальная переменная x типа int с модификатором final, что делает ее значение неизменяемым, и инициализируется числом 3.
- // x = 4; — закомментированная строка, которая при раскомментировании вызовет ошибку компиляции, так как переменной final нельзя присвоить новое значение.
- System.out.println(x); — в консоль выводится значение переменной x, то есть 3.

## Q11

```java
public class Q11 {
    private int value;
    Q11(int value) {
        this.value = value;
    }
    public int getValue() {
        return value;
    }
    public static void main(String[] args) {
        Q11 q = new Q11(42);
        System.out.println(q.getValue());
    }
}
```

**Ожидаемый вывод:**

```
42
```

**Построчно:**

- public class Q11 { — объявляется публичный класс Q11.
- private int value; — объявляется приватное поле value типа int, доступное только внутри этого класса.
- Q11(int value) { this.value = value; } — конструктор, который принимает параметр value и присваивает его значение полю value текущего объекта через ключевое слово this.
- public int getValue() { return value; } — публичный метод-геттер, который возвращает значение поля value.
- Q11 q = new Q11(42); — в методе main создается новый объект Q11, в конструктор передается 42, и поле value инициализируется этим значением.
- System.out.println(q.getValue()); — вызывается метод getValue у объекта q, его результат (42) выводится в консоль.

## Q12

```java
public class Q12 {
    String lang = "Java";
    public static void main(String[] args) {
        Q12 q = new Q12();
        System.out.println(q.lang);
    }
}
```

**Ожидаемый вывод:**

```
Java
```

**Построчно:**

- public class Q12 { — объявляется публичный класс Q12.
- String lang = "Java"; — в классе создается нестатическое поле lang типа String, которое сразу инициализируется значением "Java".
- public static void main(String[] args) { — объявляется метод main, точка входа в программу.
- Q12 q = new Q12(); — создается новый объект класса Q12, его поле lang автоматически получает значение "Java".
- System.out.println(q.lang); — в консоль выводится значение поля lang объекта q, то есть Java.

## Q13 · на проверку

```java
public class Q13 {
    public static void main(String[] args) {
        int x = 1;
        {
            int x2 = 2;
            System.out.println(x2);
        }
        // System.out.println(x2); // раскомментируйте: что произойдет?
        System.out.println(x);
    }
}
```

**Ожидаемый вывод:**

```
2
1
```

**Построчно:**

- public class Q13 { — объявляется публичный класс Q13.
- public static void main(String[] args) { — объявляется метод main, точка входа в программу.
- int x = 1; — создается локальная переменная x типа int и инициализируется значением 1.
- { int x2 = 2; System.out.println(x2); } — создается блок кода, внутри которого объявляется переменная x2 со значением 2, и это значение выводится в консоль.
- // System.out.println(x2); — закомментированная строка, которая при раскомментировании вызовет ошибку компиляции, так как переменная x2 существует только внутри блока, где была объявлена.
- System.out.println(x); — в консоль выводится значение переменной x, то есть 1.

## Q14

```java
public class Q14 {
    int num = 10;
    void print() {
        int num = 20;
        System.out.println(num);
        System.out.println(this.num);
    }
    public static void main(String[] args) {
        new Q14().print();
    }
}
```

**Ожидаемый вывод:**

```
20
10
```

**Построчно:**

- public class Q14 { — объявляется публичный класс Q14.
- int num = 10; — создается нестатическое поле num типа int, инициализируемое значением 10.
- void print() { — определяется нестатический метод print без параметров и возвращаемого значения.
- int num = 20; — внутри метода объявляется локальная переменная num со значением 20, которая перекрывает доступ к полю num в пределах этого метода.
- System.out.println(num); — выводится значение локальной переменной num, то есть 20, а System.out.println(this.num); выводит значение поля текущего объекта (10).
- new Q14().print(); — создается новый объект класса Q14 и сразу вызывается его метод print, что приводит к выводу 20 и 10 в консоль.

## Q15

```java
public class Q15 {
    String greet(String name) {
        return "Hello, " + name;
    }
    public static void main(String[] args) {
        Q15 q = new Q15();
        String msg = q.greet("Alex");
        System.out.println(msg);
    }
}
```

**Ожидаемый вывод:**

```
Hello, Alex
```

**Построчно:**

- public class Q15 { — объявляется публичный класс Q15.
- String greet(String name) { return "Hello, " + name; } — определяется метод greet, который принимает параметр name и возвращает строку с приветствием, объединяя "Hello, " и значение name.
- public static void main(String[] args) { — объявляется метод main, точка входа в программу.
- Q15 q = new Q15(); — создается новый объект класса Q15 и ссылка на него сохраняется в переменной q.
- String msg = q.greet("Alex"); — вызывается метод greet у объекта q с аргументом "Alex", результат ("Hello, Alex") сохраняется в переменной msg.
- System.out.println(msg); — в консоль выводится содержимое переменной msg, то есть Hello, Alex.

---

**Решение:** отметить Q, где формулировка неверна или неполная; остальные принять.
