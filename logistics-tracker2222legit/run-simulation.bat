@echo off
echo Compiling SimulationDemo...
javac -sourcepath src\main\java src\main\java\com\logistics\SimulationDemo.java
if %errorlevel% neq 0 (
    echo Compilation failed!
    pause
    exit /b %errorlevel%
)
echo Running SimulationDemo...
echo.
java -cp src\main\java com.logistics.SimulationDemo
echo.
pause
