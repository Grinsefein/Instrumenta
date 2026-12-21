package app.workdesk.rationes.engine

import kotlin.math.abs

object FormulaEngine {
    private val refColors = listOf("#1A73E8", "#EA4335", "#9334E6", "#F29900", "#137333")

    fun colToLetter(col: Int): String {
        var c = col + 1
        var out = ""
        while (c > 0) {
            val rem = (c - 1) % 26
            out = ('A' + rem) + out
            c = (c - 1) / 26
        }
        return out
    }

    fun address(row: Int, col: Int): String = "${colToLetter(col)}${row + 1}"

    fun parseAddress(addr: String): Pair<Int, Int>? {
        val m = Regex("^([A-Za-z]+)([1-9][0-9]*)$").matchEntire(addr.trim()) ?: return null
        val letters = m.groupValues[1].uppercase()
        var col = 0
        for (ch in letters) col = col * 26 + (ch - 'A' + 1)
        return (m.groupValues[2].toInt() - 1) to (col - 1)
    }

    fun extractReferencedKeys(formula: String): Map<String, String> {
        if (!formula.startsWith("=")) return emptyMap()
        val out = linkedMapOf<String, String>()
        val regex = Regex("([A-Za-z]+[1-9][0-9]*)(?::([A-Za-z]+[1-9][0-9]*))?")
        var idx = 0
        for (match in regex.findAll(formula.drop(1))) {
            val color = refColors[idx % refColors.size]
            val start = parseAddress(match.groupValues[1]) ?: continue
            val end = match.groupValues[2].takeIf { it.isNotEmpty() }?.let { parseAddress(it) } ?: start
            val rMin = minOf(start.first, end.first)
            val rMax = maxOf(start.first, end.first)
            val cMin = minOf(start.second, end.second)
            val cMax = maxOf(start.second, end.second)
            for (r in rMin..rMax) for (c in cMin..cMax) out["$r:$c"] = color
            idx++
        }
        return out
    }

    fun evaluate(raw: String, lookup: (String) -> String): String {
        if (!raw.startsWith("=")) return raw
        val expr = raw.drop(1).trim()
        return runCatching {
            val v = evalExpr(expr, lookup, mutableSetOf())
            if (v % 1.0 == 0.0 && abs(v) < 1e12) v.toLong().toString() else "%.2f".format(v)
        }.getOrElse { "#ERR" }
    }

    private fun rangeValues(rangeStr: String, lookup: (String) -> String, visited: MutableSet<String>): List<Double> {
        val parts = rangeStr.split(":")
        val start = parseAddress(parts[0]) ?: return emptyList()
        val end = parts.getOrNull(1)?.let { parseAddress(it) } ?: start
        val out = mutableListOf<Double>()
        for (r in minOf(start.first, end.first)..maxOf(start.first, end.first)) {
            for (c in minOf(start.second, end.second)..maxOf(start.second, end.second)) {
                val key = "$r:$c"
                if (visited.add(key)) {
                    val cell = lookup(key)
                    val num = if (cell.startsWith("=")) evalExpr(cell.drop(1).trim(), lookup, visited) else cell.toDoubleOrNull()
                    if (num != null) out.add(num)
                    visited.remove(key)
                }
            }
        }
        return out
    }

    private fun evalExpr(expr: String, lookup: (String) -> String, visited: MutableSet<String>): Double {
        val fnMatch = Regex("^([A-Za-z]+)\\((.*)\\)$").matchEntire(expr)
        if (fnMatch != null) {
            val fn = fnMatch.groupValues[1].uppercase()
            val args = fnMatch.groupValues[2].split(",").map { it.trim() }
            return when (fn) {
                "SUM" -> args.flatMap { rangeValues(it, lookup, visited) }.sum()
                "AVERAGE", "AVG" -> args.flatMap { rangeValues(it, lookup, visited) }.let { if (it.isEmpty()) 0.0 else it.average() }
                "MIN" -> args.flatMap { rangeValues(it, lookup, visited) }.minOrNull() ?: 0.0
                "MAX" -> args.flatMap { rangeValues(it, lookup, visited) }.maxOrNull() ?: 0.0
                "COUNT" -> args.flatMap { rangeValues(it, lookup, visited) }.size.toDouble()
                "IF" -> {
                    val cond = args.getOrNull(0) ?: "0"
                    val truth = evalCondition(cond, lookup, visited)
                    evalExpr(if (truth) args.getOrElse(1) { "0" } else args.getOrElse(2) { "0" }, lookup, visited)
                }
                else -> 0.0
            }
        }
        expr.toDoubleOrNull()?.let { return it }
        parseAddress(expr)?.let { (r, c) ->
            val raw = lookup("$r:$c")
            return if (raw.startsWith("=")) evalExpr(raw.drop(1).trim(), lookup, visited) else raw.toDoubleOrNull() ?: 0.0
        }
        for (op in listOf('+', '-', '*', '/')) {
            val idx = expr.lastIndexOf(op)
            if (idx > 0) {
                val left = evalExpr(expr.substring(0, idx).trim(), lookup, visited)
                val right = evalExpr(expr.substring(idx + 1).trim(), lookup, visited)
                return when (op) {
                    '+' -> left + right
                    '-' -> left - right
                    '*' -> left * right
                    else -> if (right == 0.0) Double.NaN else left / right
                }
            }
        }
        return 0.0
    }

    private fun evalCondition(cond: String, lookup: (String) -> String, visited: MutableSet<String>): Boolean {
        for (op in listOf(">=", "<=", "!=", ">", "<", "=")) {
            val idx = cond.indexOf(op)
            if (idx > 0) {
                val l = evalExpr(cond.substring(0, idx).trim(), lookup, visited)
                val r = evalExpr(cond.substring(idx + op.length).trim(), lookup, visited)
                return when (op) {
                    ">=" -> l >= r
                    "<=" -> l <= r
                    "!=" -> l != r
                    ">" -> l > r
                    "<" -> l < r
                    else -> l == r
                }
            }
        }
        return evalExpr(cond, lookup, visited) != 0.0
    }
}
