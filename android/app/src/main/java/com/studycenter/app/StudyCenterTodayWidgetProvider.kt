package com.studycenter.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class StudyCenterTodayWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId)
        }
    }

    companion object {
        private const val PREFS_NAME = "CapacitorStorage"
        private const val WIDGET_DATA_KEY = "study_center_widget_data"

        private data class ItemRowIds(
            val rowId: Int,
            val iconId: Int,
            val titleId: Int,
            val metaId: Int
        )

        private val ROW_IDS = listOf(
            ItemRowIds(
                R.id.today_item_row_1,
                R.id.today_item_icon_1,
                R.id.today_item_title_1,
                R.id.today_item_meta_1
            ),
            ItemRowIds(
                R.id.today_item_row_2,
                R.id.today_item_icon_2,
                R.id.today_item_title_2,
                R.id.today_item_meta_2
            ),
            ItemRowIds(
                R.id.today_item_row_3,
                R.id.today_item_icon_3,
                R.id.today_item_title_3,
                R.id.today_item_meta_3
            )
        )

        private data class AgendaItem(
            val title: String,
            val meta: String,
            val kind: String
        )

        private fun formatTodayHeader(): String {
            val locale = Locale("es", "ES")
            val raw = SimpleDateFormat("EEE d MMM", locale).format(Date())
                .replace(".", "")
                .trim()
            return raw.replaceFirstChar { if (it.isLowerCase()) it.titlecase(locale) else it.toString() }
        }

        private fun formatMinutes(minutes: Int): String {
            if (minutes < 60) return "${minutes}m"
            val h = minutes / 60
            val m = minutes % 60
            return if (m == 0) "${h}h" else "${h}h ${m}m"
        }

        private fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val rawJson = prefs.getString(WIDGET_DATA_KEY, null)

            var avgProgress = 0
            var todaySessions = 0
            var todayMinutes = 0
            var streakDays = 0
            var todayDoneCount = 0
            var todayTotalCount = 0
            var moreItemsCount = 0
            var pomodoroState = "idle"
            var pomodoroDisplay = ""
            var nextExamTitle: String? = null
            var nextExamBadge: String? = null
            val items = mutableListOf<AgendaItem>()

            if (!rawJson.isNullOrBlank()) {
                try {
                    val json = JSONObject(rawJson)
                    avgProgress = json.optInt("avgProgress", 0).coerceIn(0, 100)
                    todaySessions = json.optInt("todaySessions", 0).coerceAtLeast(0)
                    todayMinutes = json.optInt("todayMinutes", 0).coerceAtLeast(0)
                    streakDays = json.optInt("streakDays", 0).coerceAtLeast(0)
                    todayDoneCount = json.optInt("todayDoneCount", 0).coerceAtLeast(0)
                    todayTotalCount = json.optInt("todayTotalCount", 0).coerceAtLeast(0)
                    moreItemsCount = json.optInt("moreItemsCount", 0).coerceAtLeast(0)
                    pomodoroState = json.optString("pomodoroState", "idle")
                    pomodoroDisplay = json.optString("pomodoroDisplay", "")

                    if (!json.isNull("nextExamTitle")) {
                        nextExamTitle = json.optString("nextExamTitle", "").ifBlank { null }
                    }
                    if (!json.isNull("nextExamBadge")) {
                        nextExamBadge = json.optString("nextExamBadge", "").ifBlank { null }
                    }

                    val arr: JSONArray? = json.optJSONArray("agendaItems")
                    if (arr != null) {
                        for (i in 0 until minOf(arr.length(), ROW_IDS.size)) {
                            val obj = arr.optJSONObject(i) ?: continue
                            val title = obj.optString("title", "").trim()
                            if (title.isEmpty()) continue
                            val meta = obj.optString("meta", "").trim()
                            val kind = obj.optString("kind", "agenda")
                            items.add(AgendaItem(title, meta, kind))
                        }
                    } else {
                        // Compatibilidad si aún no se ha sincronizado el nuevo formato
                        val fallbackTitle = json.optString("nextTaskTitle", "").trim()
                        val fallbackKind = json.optString("nextTaskKind", "none")
                        if (fallbackTitle.isNotEmpty() && fallbackKind != "none") {
                            items.add(
                                AgendaItem(
                                    title = fallbackTitle,
                                    meta = json.optString("nextTaskSubtitle", ""),
                                    kind = fallbackKind
                                )
                            )
                        }
                    }
                } catch (_: Exception) {
                    // Mantener valores seguros por defecto
                }
            }

            val statusPill = when {
                (pomodoroState == "running" || pomodoroState == "paused") && pomodoroDisplay.isNotBlank() ->
                    pomodoroDisplay
                streakDays > 0 && todayMinutes > 0 ->
                    "⏱ ${formatMinutes(todayMinutes)} · 🔥 ${streakDays}d"
                streakDays > 0 ->
                    "🔥 ${streakDays}d racha"
                todayMinutes > 0 ->
                    "⏱ ${formatMinutes(todayMinutes)} hoy"
                else ->
                    "0m hoy"
            }

            val views = RemoteViews(context.packageName, R.layout.study_center_today_widget)
            views.setTextViewText(R.id.today_widget_date, formatTodayHeader())
            views.setTextViewText(R.id.today_widget_status_pill, statusPill)

            if (todayTotalCount > 0) {
                views.setViewVisibility(R.id.today_widget_ratio, View.VISIBLE)
                views.setTextViewText(R.id.today_widget_ratio, "$todayDoneCount/$todayTotalCount")
            } else {
                views.setViewVisibility(R.id.today_widget_ratio, View.GONE)
            }

            val accentColor = ContextCompat.getColor(context, R.color.widget_accent)
            val examColor = ContextCompat.getColor(context, R.color.widget_exam_text)

            if (items.isEmpty()) {
                views.setViewVisibility(R.id.today_widget_empty, View.VISIBLE)
                val emptyText = if (rawJson.isNullOrBlank()) {
                    context.getString(R.string.widget_empty_title)
                } else {
                    context.getString(R.string.widget_today_empty)
                }
                views.setTextViewText(R.id.today_widget_empty, emptyText)
                for (row in ROW_IDS) {
                    views.setViewVisibility(row.rowId, View.GONE)
                }
            } else {
                views.setViewVisibility(R.id.today_widget_empty, View.GONE)
                for (index in ROW_IDS.indices) {
                    val row = ROW_IDS[index]
                    if (index < items.size) {
                        val item = items[index]
                        views.setViewVisibility(row.rowId, View.VISIBLE)
                        val icon = when (item.kind) {
                            "exam" -> "🎓"
                            "reminder" -> "⏰"
                            else -> "•"
                        }
                        views.setTextViewText(row.iconId, icon)
                        views.setTextColor(
                            row.iconId,
                            if (item.kind == "exam") examColor else accentColor
                        )
                        views.setTextViewText(row.titleId, item.title)
                        views.setTextViewText(row.metaId, item.meta)
                    } else {
                        views.setViewVisibility(row.rowId, View.GONE)
                    }
                }
            }

            if (!nextExamTitle.isNullOrBlank()) {
                val examText = if (!nextExamBadge.isNullOrBlank()) {
                    "🎓 $nextExamTitle · $nextExamBadge"
                } else {
                    "🎓 $nextExamTitle"
                }
                views.setViewVisibility(R.id.today_widget_exam_chip, View.VISIBLE)
                views.setViewVisibility(R.id.today_widget_footer_left, View.GONE)
                views.setTextViewText(R.id.today_widget_exam_chip, examText)
            } else {
                views.setViewVisibility(R.id.today_widget_exam_chip, View.GONE)
                views.setViewVisibility(R.id.today_widget_footer_left, View.VISIBLE)
                val footerLeft = if (todaySessions > 0) {
                    "Progreso $avgProgress% · $todaySessions ses."
                } else {
                    "Progreso medio $avgProgress%"
                }
                views.setTextViewText(R.id.today_widget_footer_left, footerLeft)
            }

            val footerRight = when {
                moreItemsCount > 0 -> "+$moreItemsCount más"
                todayMinutes > 0 && (pomodoroState == "running" || pomodoroState == "paused") ->
                    "Hoy ${formatMinutes(todayMinutes)}"
                else -> "Abrir →"
            }
            views.setTextViewText(R.id.today_widget_footer_right, footerRight)

            val launchIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val pendingIntent = PendingIntent.getActivity(
                context,
                appWidgetId + 10_000,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.today_widget_root, pendingIntent)

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
