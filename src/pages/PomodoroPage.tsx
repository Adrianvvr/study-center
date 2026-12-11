import PomodoroTimer from '../components/pomodoro/PomodoroTimer'
import PomodoroSettings from '../components/pomodoro/PomodoroSettings'

export default function PomodoroPage(): React.JSX.Element {
  return (
    <div className="space-y-5 pb-16">
      <div className="on-wallpaper px-3 py-2">
        <h1 className="text-2xl font-semibold">Pomodoro</h1>
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <PomodoroTimer />
        <PomodoroSettings />
      </div>
    </div>
  )
}
