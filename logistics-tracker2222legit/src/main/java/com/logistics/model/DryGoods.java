package com.logistics.model;

public abstract class DryGoods implements Cargo {
    private String sku;
    private double weight;

    public DryGoods(String sku, double weight) {
        this.sku = sku;
        this.weight = weight;
    }

    @Override
    public String getSku() { return sku; }

    @Override
    public double getWeight() { return weight; }
}
