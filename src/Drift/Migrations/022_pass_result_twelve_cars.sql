-- The pass's garage has twelve cars: the second row of the table of thirteen (the packed BMW M3 E96) is gone, and every car after it
-- moved one row up (game/sakura/cars.js `former`). A result names its car by the row, so the rows kept before follow: a result driven
-- with the car that is gone names the first car (as every number the pass does not know), the others keep their car.
update drift_pass_result set car_id = case when car_id = 1 then 0 else car_id - 1 end where car_id >= 1;
