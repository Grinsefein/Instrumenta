package app.workdesk.demonstratio.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

private val DemonstratioLight = lightColorScheme(
    primary = Color(0xFFC2591A),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFFEEFC3),
    onPrimaryContainer = Color(0xFF4A2005),
    secondaryContainer = Color(0xFFF6F2EC),
    background = Color(0xFFFAF8F5),
    surface = Color(0xFFFFFFFF),
    surfaceVariant = Color(0xFFF6F2EC),
    outlineVariant = Color(0xFFE6DDD2),
)

private val DemonstratioDark = darkColorScheme(
    primary = Color(0xFFFFB686),
    onPrimary = Color(0xFF532200),
    primaryContainer = Color(0xFF7B3306),
    onPrimaryContainer = Color(0xFFFEEFC3),
    background = Color(0xFF161310),
    surface = Color(0xFF1F1B17),
    surfaceVariant = Color(0xFF2B251F),
)

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun DemonstratioTheme(darkTheme: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    MaterialExpressiveTheme(
        colorScheme = if (darkTheme) DemonstratioDark else DemonstratioLight,
        motionScheme = MotionScheme.expressive(),
        shapes = Shapes(
            small = RoundedCornerShape(10.dp),
            medium = RoundedCornerShape(18.dp),
            large = RoundedCornerShape(24.dp),
            extraLarge = RoundedCornerShape(28.dp),
        ),
        content = content,
    )
}
