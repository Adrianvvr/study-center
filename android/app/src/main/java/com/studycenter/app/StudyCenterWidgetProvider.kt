package com.studycenter.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONObject

class StudyCenterWidgetProvider : AppWidgetProvider() {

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

        private fun updateAppWidget(
            context: Context,
            appWidgetManager: AppWidgetManager,
            appWidgetId: Int
        ) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val rawJson = prefs.getString(WIDGET_DATA_KEY, null)

            var nextTaskTitle = context.getString(R.string.widget_empty_title)
            var nextTaskSubtitle = context.getString(R.string.widget_empty_subtitle)
            var pendingTasksCount = 0
            var avgProgress = 0
            var todaySessions = 0
            var todayMinutes = 0
            var pomodoroDisplay = context.getString(R.string.widget_pomodoro_idle)

            if (!rawJson.isNullOrBlank()) {
                try {
                    val json = JSONObject(rawJson)
                    nextTaskTitle = json.optString("nextTaskTitle", nextTaskTitle)
                        .ifBlank { nextTaskTitle }
                    nextTaskSubtitle = json.optString("nextTaskSubtitle", nextTaskSubtitle)
                        .ifBlank { nextTaskSubtitle }
                    pendingTasksCount = json.optInt("pendingTasksCount", 0).coerceAtLeast(0)
                    avgProgress = json.optInt("avgProgress", 0).coerceIn(0, 100)
                    todaySessions = json.optInt("todaySessions", 0).coerceAtLeast(0)
                    todayMinutes = json.optInt("todayMinutes", 0).coerceAtLeast(0)
                    pomodoroDisplay = json.optString("pomodoroDisplay", pomodoroDisplay)
                        .ifBlank { pomodoroDisplay }
                } catch (_: Exception) {
                    // Mantener valores seguros por defecto si el JSON aún está vacío o corrupto
                }
            }

            val progressSummary = if (pendingTasksCount > 0) {
                "Progreso $avgProgress% · $pendingTasksCount pend."
            } else {
                "Progreso $avgProgress% · Al día"
            }

            val todaySummary = if (todayMinutes > 0 || todaySessions > 0) {
                "Hoy: $todaySessions ses. · $todayMinutes min"
            } else {
                context.getString(R.string.widget_today_placeholder)
            }

            val views = RemoteViews(context.packageName, R.layout.study_center_widget).apply {
                setTextViewText(R.id.widget_title, context.getString(R.string.app_name))
                setTextViewText(R.id.widget_pomodoro_badge, pomodoroDisplay)
                setTextViewText(R.id.widget_next_task_title, nextTaskTitle)
                setTextViewText(R.id.widget_next_task_subtitle, nextTaskSubtitle)
                setTextViewText(R.id.widget_progress_text, progressSummary)
                setTextViewText(R.id.widget_today_stats, todaySummary)
                setProgressBar(R.id.widget_progress_bar, 100, avgProgress, false)
            }

            val launchIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val pendingIntent = PendingIntent.getActivity(
                context,
                appWidgetId,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_root, pendingIntent)

            appWidgetManager.updateAppWidget(appWidgetId, views)
        }
    }
}
